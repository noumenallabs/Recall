-- Several migrations in this batch replaced the same functions, each written against the
-- definition before the batch. Applied in order, the last one would drop the others' changes
-- and leave extra overloads with the same name. This file leaves one definition of each,
-- carrying every change: timed tutor and untimed blocks (0113), focus subjects (0114), mock
-- review shares and sources (0115), flashcards (0116), topics (0117), cram and review order (0118).
-- It also teaches restore_my_data() about flashcards and the newer settings, because a
-- "replace" restore clears flashcards first and must put back the ones in the file.
begin;

drop function if exists traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], text[]);
drop function if exists traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], int);
drop function if exists traps.bank_pool_source_counts(text[], text, text, text[], text[]);
drop function if exists traps.bank_pool_source_counts(text[], text, text, text[], int);
drop function if exists traps.bank_pool(uuid, text[], text, text[], text, text[], text[]);
drop function if exists traps.bank_pool(uuid, text[], text, text[], text, text[], int);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text, text[]);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text, int);
drop function if exists traps.create_custom_run(text[], text[], text, int, text, text[], int, int);
drop function if exists traps.create_custom_run(text[], text[], text, int, text, text[], text[]);
drop function if exists traps.create_custom_run(text[], text[], text, int, text, text[], boolean, int);
drop function if exists traps.update_custom_run(uuid, text, uuid, int, int, text);
drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text[], boolean);
drop function if exists traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text, text);

create or replace function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text,
  p_concepts text[] default null,
  p_due_days int default 7
) returns table(
  item_id uuid, version_id uuid, concept_id text, subject text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean, is_noted boolean
)
language sql stable as $$
  with latest as (
    select distinct on (a.item_id)
      a.item_id,
      a.created_at,
      a.correct,
      a.confidence
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
  ),
  attempt_max as (
    select
      a.item_id,
      max(a.created_at) filter (where not a.correct and a.confidence = 'sure') as max_confident_miss_at,
      max(a.created_at) filter (where a.correct) as max_correct_at
    from traps.attempts a
    where a.student_id = p_student
    group by a.item_id
  ),
  holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = p_student and dg.finished_at is null
  )
  select p.item_id, p.version_id, p.concept_id, c.subject,
    h.item_id is not null,
    (l.item_id is null or (greatest(ar.reset_at, sr.reset_at) is not null and l.created_at < greatest(ar.reset_at, sr.reset_at))),
    (l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and not l.correct),
    coalesce(l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and l.correct and l.confidence = 'guess', false),
    coalesce(not l.correct and am.max_confident_miss_at > coalesce(am.max_correct_at, '-infinity'::timestamptz), false),
    s.due_on is not null and s.due_on <= traps.today() + coalesce(p_due_days, 7),
    sv.item_id is not null,
    qn.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join traps.qbank_resets ar on ar.student_id = p_student and ar.subject = ''
  left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = c.subject
  left join holds h on h.item_id = p.item_id
  left join latest l on l.item_id = p.item_id
  left join attempt_max am on am.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
  left join traps.question_notes qn on qn.student_id = p_student and qn.item_id = p.item_id
  left join traps.option_share_totals d on d.version_id = p.version_id
  where p.kind = 'question'
    and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
    and (p_concept is null or p.concept_id = p_concept)
    and (p_concepts is null or cardinality(p_concepts) = 0 or p.concept_id = any(p_concepts))
    and (
      p_difficulty = 'any'
      or (coalesce(d.attempts, 0) >= 50 and (
        (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
        or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
        or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
      ))
    )
$$;

create or replace function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text,
  p_saved_tags text[] default null,
  p_concepts text[] default null,
  p_due_days int default 7
) returns table(item_id uuid, version_id uuid, concept_id text, subject text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id, f.subject
  from traps.bank_pool_flags(p_student, p_subjects, p_concept, p_difficulty, p_concepts, p_due_days) f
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
      or ('noted' = any(p_sources) and f.is_noted)
    )
$$;

create or replace function traps.study_profile_with_plan(
  p_student uuid,
  p_daily_target int,
  p_review_target int,
  p_new_target int,
  p_missed_days int
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_has_push boolean;
begin
  v_has_push := exists (select 1 from traps.push_subscriptions ps where ps.student_id = p_student);

  return coalesce((
    select jsonb_build_object(
      'exam', p.exam,
      'showMarks', p.show_marks,
      'reminder', p.reminder,
      'theme', p.theme,
      'textSize', p.text_size,
      'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
      'dailyMinutes', p.daily_minutes,
      'weeklySchedule', to_jsonb(p.weekly_schedule),
      'reminderTz', p.reminder_tz,
      'reminderEnabled', p.reminder_enabled,
      'reminderChannel', p.reminder_channel,
      'hasPushSubscription', v_has_push,
      'dailyTarget', p_daily_target,
      'reviewTarget', p_review_target,
      'newTarget', p_new_target,
      'missedDays', p_missed_days,
      'dailyNewCap', p.daily_new_cap,
      'dailyReviewCap', p.daily_review_cap,
      'desiredRetention', p.desired_retention,
      'leechThreshold', p.leech_threshold,
      'leechAction', p.leech_action,
      'focusSubjects', to_jsonb(p.focus_subjects),
      'newReviewMix', p.new_review_mix,
      'reviewSortOrder', p.review_sort_order
    )
    from traps.prefs p where p.student_id = p_student
  ), jsonb_build_object(
    'exam', 'neetpg',
    'showMarks', false,
    'reminder', null,
    'theme', 'system',
    'textSize', 'm',
    'targetSitting', null,
    'dailyMinutes', 60,
    'weeklySchedule', null,
    'reminderTz', 'Asia/Kolkata',
    'reminderEnabled', false,
    'reminderChannel', 'email',
    'hasPushSubscription', v_has_push,
    'dailyTarget', p_daily_target,
    'reviewTarget', p_review_target,
    'newTarget', p_new_target,
    'missedDays', p_missed_days,
    'dailyNewCap', null,
    'dailyReviewCap', null,
    'desiredRetention', 90,
    'leechThreshold', 8,
    'leechAction', 'suspend',
    'focusSubjects', null,
    'newReviewMix', 'due_first',
    'reviewSortOrder', 'due_date'
  ));
end;
$$;

create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any',
  p_saved_tags text[] default null,
  p_concepts text[] default null,
  p_due_days int default 7
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_due_days int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_due_days := coalesce(p_due_days, 7);
  if v_due_days not in (3, 7, 14) then
    raise exception 'invalid due window' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, null, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);
  perform traps.bank_check_concepts(p_concepts);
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
      'noted', count(*) filter (where f.is_noted)::int,
      'all', count(*)::int
    )
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, p_concepts, v_due_days) f
    where not f.held
  );
end;
$$;

create or replace function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10,
  p_saved_tags text[] default null,
  p_concepts text[] default null,
  p_due_days int default 7
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_due_days int;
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
  v_due_days := coalesce(p_due_days, 7);
  if v_due_days not in (3, 7, 14) then
    raise exception 'invalid due window' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);
  perform traps.bank_check_concepts(p_concepts);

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
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags, p_concepts, v_due_days) bp
    ) k
    where p_after_hash is null or (k.k1, k.k2, k.item_id) > (v_a1, v_a2, p_after_id)
  ),
  page_rows as materialized (
    select a.item_id, a.k1, a.k2,
      traps.bank_key_hex(a.k1) || traps.bank_key_hex(a.k2) as h
    from after_pos a
    order by a.k1, a.k2, a.item_id
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        qv.view || jsonb_build_object('posHash', pr.h)
        order by pr.k1, pr.k2, pr.item_id
      )
      from page_rows pr
      join traps.question_views(array(select item_id from page_rows)) qv on qv.item_id = pr.item_id
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.k1 desc, pr.k2 desc, pr.item_id desc limit 1)
  into v_items, v_remaining, v_next_cursor;

  v_count := jsonb_array_length(v_items);

  if v_remaining = 0 then
    select count(*)::int into v_held
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, p_concepts, v_due_days) f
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

create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null,
  p_saved_tags text[] default null,
  p_block_size int default null,
  p_duration_minutes int default null,
  p_concepts text[] default null,
  p_cram boolean default false,
  p_due_days int default 7
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_saved_tags text[];
  v_remaining_ms int;
  v_concepts text[];
  v_concept_titles text[];
  v_cram boolean;
  v_due_days int;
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
    where s is null or s not in ('unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'noted', 'all')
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

  if (p_block_size is null) <> (p_duration_minutes is null) then
    raise exception 'invalid timed tutor config' using errcode = '22023';
  end if;
  if p_block_size is not null and (p_block_size < 1 or p_block_size > 100) then
    raise exception 'invalid block size' using errcode = '22023';
  end if;
  if p_duration_minutes is not null and (p_duration_minutes < 1 or p_duration_minutes > 240) then
    raise exception 'invalid duration' using errcode = '22023';
  end if;
  v_remaining_ms := case when p_duration_minutes is not null then p_duration_minutes * 60000 else null end;

  if p_saved_tags is not null and cardinality(p_saved_tags) > 0 then
    perform traps.bank_check_saved_tags(p_saved_tags);
    select array_agg(distinct k order by k) into v_saved_tags from unnest(p_saved_tags) k;
  else
    v_saved_tags := null;
  end if;

  v_cram := coalesce(p_cram, false);
  v_due_days := coalesce(p_due_days, 7);
  if v_due_days not in (3, 7, 14) then
    raise exception 'invalid due window' using errcode = '22023';
  end if;

  if p_concepts is not null and cardinality(p_concepts) > 0 then
    perform traps.bank_check_concepts(p_concepts);
    select array_agg(distinct btrim(c) order by btrim(c)) into v_concepts from unnest(p_concepts) c;
  else
    v_concepts := null;
  end if;

  if not exists (
    select 1
    from traps.bank_pool(v_student, v_subjects, null, v_sources, p_difficulty, v_saved_tags, v_concepts, v_due_days)
    limit 1
  ) then
    raise exception 'no matching questions' using errcode = '55000';
  end if;

  insert into traps.custom_runs (
    student_id, seed, subjects, concepts, sources, difficulty, checkpoint_size, saved_tags,
    block_size, duration_minutes, remaining_ms, cram, due_days
  ) values (
    v_student, v_seed, v_subjects, v_concepts, v_sources, p_difficulty, p_checkpoint_size, v_saved_tags,
    p_block_size, p_duration_minutes, v_remaining_ms, v_cram, v_due_days::smallint
  )
  returning * into v_row;

  if v_row.concepts is not null and cardinality(v_row.concepts) > 0 then
    select array_agg(c.title order by u.ord)
    into v_concept_titles
    from unnest(v_row.concepts) with ordinality as u(concept_id, ord)
    join traps.concepts c on c.concept_id = u.concept_id;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'concepts', to_jsonb(v_row.concepts),
    'conceptTitles', to_jsonb(v_concept_titles),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'blockSize', v_row.block_size,
    'durationMinutes', v_row.duration_minutes,
    'remainingMs', v_row.remaining_ms,
    'cram', v_row.cram,
    'dueDays', v_row.due_days,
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
  v_concept_titles text[];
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

  if v_row.concepts is not null and cardinality(v_row.concepts) > 0 then
    select array_agg(c.title order by u.ord)
    into v_concept_titles
    from unnest(v_row.concepts) with ordinality as u(concept_id, ord)
    join traps.concepts c on c.concept_id = u.concept_id;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'concepts', to_jsonb(v_row.concepts),
    'conceptTitles', to_jsonb(v_concept_titles),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'blockSize', v_row.block_size,
    'durationMinutes', v_row.duration_minutes,
    'remainingMs', v_row.remaining_ms,
    'cram', v_row.cram,
    'dueDays', v_row.due_days,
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
        'concepts', to_jsonb(r.concepts),
        'conceptTitles', to_jsonb(r.concept_titles),
        'sources', to_jsonb(r.sources),
        'savedTags', to_jsonb(r.saved_tags),
        'difficulty', r.difficulty,
        'checkpointSize', r.checkpoint_size,
        'blockSize', r.block_size,
        'durationMinutes', r.duration_minutes,
        'remainingMs', r.remaining_ms,
        'cram', r.cram,
        'dueDays', r.due_days,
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
      select
        cr.*,
        case
          when cr.concepts is not null and cardinality(cr.concepts) > 0 then (
            select array_agg(c.title order by u.ord)
            from unnest(cr.concepts) with ordinality as u(concept_id, ord)
            join traps.concepts c on c.concept_id = u.concept_id
          )
          else null
        end as concept_titles
      from traps.custom_runs cr
      where cr.student_id = v_student
        and cr.dismissed_at is null
      order by cr.updated_at desc, cr.id desc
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
  p_status text default null,
  p_remaining_ms int default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
  v_concept_titles text[];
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
  if p_remaining_ms is not null and (p_remaining_ms < 0 or p_remaining_ms > 240 * 60000) then
    raise exception 'invalid remaining time' using errcode = '22023';
  end if;

  v_student := gate.actor();

  update traps.custom_runs
  set resume_hash = p_resume_hash,
      resume_item_id = p_resume_item_id,
      answered_count = p_answered_count,
      correct_count = p_correct_count,
      remaining_ms = case when p_remaining_ms is not null then p_remaining_ms else remaining_ms end,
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

  if v_row.concepts is not null and cardinality(v_row.concepts) > 0 then
    select array_agg(c.title order by u.ord)
    into v_concept_titles
    from unnest(v_row.concepts) with ordinality as u(concept_id, ord)
    join traps.concepts c on c.concept_id = u.concept_id;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'concepts', to_jsonb(v_row.concepts),
    'conceptTitles', to_jsonb(v_concept_titles),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'blockSize', v_row.block_size,
    'durationMinutes', v_row.duration_minutes,
    'remainingMs', v_row.remaining_ms,
    'cram', v_row.cram,
    'dueDays', v_row.due_days,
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
 v_deadline_at timestamptz;
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_scope_subjects text[];
 v_subject_count int;
 v_per_subject int;
 v_subjects text[];
 v_concepts text[];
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
 where ms.student_id = v_student
   and ms.submitted_at is null
   and ms.abandoned_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null or v_session.abandoned_at is not null then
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

 -- Custom exam block path (Timed or Untimed)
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

  if p_custom->'concepts' is not null and jsonb_typeof(p_custom->'concepts') <> 'null' then
   if jsonb_typeof(p_custom->'concepts') <> 'array' then
    raise exception 'invalid concepts' using errcode='22023';
   end if;
   select array_agg(distinct btrim(c) order by btrim(c)) into v_concepts
   from jsonb_array_elements_text(p_custom->'concepts') as c
   where length(btrim(c)) > 0;
   if v_concepts is not null and cardinality(v_concepts) = 0 then
    v_concepts := null;
   end if;
  else
   v_concepts := null;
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

  if not (p_custom ? 'durationMinutes')
     or p_custom->'durationMinutes' is null
     or jsonb_typeof(p_custom->'durationMinutes') = 'null' then
   v_duration_min := null;
  else
   if jsonb_typeof(p_custom->'durationMinutes') <> 'number'
      or (p_custom->>'durationMinutes') !~ '^\d{1,3}$' then
    raise exception 'invalid duration' using errcode='22023';
   end if;
   v_duration_min := (p_custom->>'durationMinutes')::int;
   if v_duration_min < 1 or v_duration_min > 240 then
    raise exception 'invalid duration' using errcode='22023';
   end if;
  end if;

  perform traps.bank_check_scope(null, v_sources, v_difficulty);
  perform traps.bank_check_saved_tags(v_saved_tags);
  perform traps.bank_check_concepts(v_concepts);

  select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
  into v_reserved
  from traps.diagnostics d
  cross join lateral unnest(d.item_ids) as u(item_id)
  where d.student_id = v_student and d.finished_at is null;

  select array_agg(distinct c.subject order by c.subject)
  into v_scope_subjects
  from traps.concepts c
  where (v_subjects is null or c.subject = any(v_subjects))
    and (v_concepts is null or c.concept_id = any(v_concepts));

  v_subject_count := coalesce(cardinality(v_scope_subjects), 0);
  if v_subject_count = 0 then
   raise exception 'no matching questions' using errcode='55000';
  end if;

  v_seed := v_student::text || ':' || clock_timestamp()::text;
  v_s1 := hashtextextended(v_seed, 1);
  v_s2 := hashtextextended(v_seed, 2);
  v_per_subject := ceil(v_requested_count::numeric / v_subject_count)::int;

  if 'all' = any(v_sources) and v_difficulty = 'any' then
   loop
    with subjects as (
     select unnest(v_scope_subjects) as subject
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
        and (v_concepts is null or c.concept_id = any(v_concepts))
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
     limit v_requested_count
    )
    select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
           array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
    into v_ids, v_versions
    from pick k
    join traps.published p on p.item_id = k.item_id and p.kind = 'question';

    exit when coalesce(cardinality(v_ids), 0) = 0
      or cardinality(v_ids) >= v_requested_count
      or v_per_subject >= v_requested_count;
    v_per_subject := v_requested_count;
   end loop;
  else
   loop
    with pool as materialized (
     select bp.item_id, bp.version_id, bp.subject
     from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty, v_saved_tags, v_concepts) bp
    ),
    subjects as (
     select distinct bp.subject
     from pool bp
    ),
    bounded as (
     select t.item_id, t.version_id, s.subject, t.h1, t.h2
     from subjects s
     cross join lateral (
      select bp.item_id, bp.version_id,
        uuid_hash_extended(bp.item_id, v_s1) as h1,
        uuid_hash_extended(bp.item_id, v_s2) as h2
      from pool bp
      where bp.subject = s.subject
      order by h1, h2, bp.item_id
      limit v_per_subject
     ) t
    ),
    ranked as (
     select b.item_id, b.version_id, b.h1, b.h2,
       row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
     from bounded b
    ),
    pick as (
     select r.item_id, r.version_id, r.round, r.h1, r.h2
     from ranked r
     order by r.round, r.h1, r.h2, r.item_id
     limit v_requested_count
    )
    select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
           array_agg(k.version_id order by k.round, k.h1, k.h2, k.item_id)
    into v_ids, v_versions
    from pick k;

    exit when coalesce(cardinality(v_ids), 0) = 0
      or cardinality(v_ids) >= v_requested_count
      or v_per_subject >= v_requested_count;
    v_per_subject := v_requested_count;
   end loop;
  end if;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no matching questions' using errcode='55000';
  end if;

  v_now := clock_timestamp();
  v_total := cardinality(v_ids);
  if v_duration_min is not null then
   v_sec_dur_sec := v_duration_min * 60;
   v_deadline_at := v_now + make_interval(secs => v_sec_dur_sec);
  else
   v_sec_dur_sec := null;
   v_deadline_at := null;
  end if;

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
   'deadlineAt', v_deadline_at,
   'locked', false,
   'lockedAt', null
  ));

  v_custom_config := jsonb_build_object(
   'subjects', case when v_subjects is null then null else to_jsonb(v_subjects) end,
   'concepts', case when v_concepts is null then null else to_jsonb(v_concepts) end,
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
   v_student, p_profile, v_now, v_deadline_at,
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

 v_total := cardinality(v_ids);
 v_base := v_total / v_section_count;
 v_rem := v_total % v_section_count;
 v_now := clock_timestamp();

 for v_s in 0..(v_section_count - 1) loop
  v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
  if v_cnt > 0 then
   v_sec_dur_min := greatest(1, round((v_sec_duration_min::numeric * v_cnt) / greatest(1, ceil(v_target_total::numeric / v_section_count)))::int);
   v_sec_dur_sec := v_sec_dur_min * 60;
   v_total_duration_sec := v_total_duration_sec + v_sec_dur_sec;
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', jsonb_array_length(v_sections),
    'label', 'Section ' || (jsonb_array_length(v_sections) + 1)::text,
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt,
    'durationSeconds', v_sec_dur_sec,
    'startedAt', case when jsonb_array_length(v_sections) = 0 then v_now else null end,
    'deadlineAt', case when jsonb_array_length(v_sections) = 0 then v_now + make_interval(secs => v_sec_dur_sec) else null end,
    'locked', false,
    'lockedAt', null
   ));
   v_cursor := v_cursor + v_cnt;
  end if;
 end loop;

 insert into traps.mock_sessions(
  student_id, profile_id, started_at, deadline_at,
  item_ids, version_ids, sections, active_section_index, custom_config
 )
 values (
  v_student, p_profile, v_now, v_now + make_interval(secs => v_total_duration_sec),
  v_ids, v_versions, v_sections, 0, null
 )
 returning * into v_session;

 set local plan_cache_mode = auto;
 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_session traps.mock_sessions;
  v_target_sec int;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  select * into v_session from traps.mock_sessions ms
  where ms.id = p_session_id and ms.student_id = gate.actor();
  if not found or v_session.submitted_at is null then
    raise exception 'mock not submitted' using errcode = '55000';
  end if;
  v_target_sec := case when v_session.profile_id = 'ini-cet' then 54 else 63 end;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'itemIndex', g.item_index,
      'itemId', g.item_id,
      'versionId', g.version_id,
      'sectionIndex', g.section_index,
      'conceptId', g.concept_id,
      'conceptSummary', g.concept_summary,
      'title', g.title,
      'subject', g.subject,
      'stem', g.body->>'stem',
      'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
        from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
      'optionShares', traps.version_option_shares(g.version_id),
      'sources', coalesce((select jsonb_agg(jsonb_build_object('label', s.a->>'label', 'url', s.a->>'url') order by s.ord)
        from (
          select a, ord from jsonb_array_elements(
            case when jsonb_typeof(g.body->'anchors') = 'array' then g.body->'anchors' else '[]'::jsonb end
          ) with ordinality x(a, ord)
          where jsonb_typeof(a->'url') = 'string' and a->>'url' like 'https://%' order by ord limit 8
        ) s), '[]'::jsonb),
      'reviewBasis', g.review_basis,
      'reviewedAt', g.reviewed_at,
      'selectedIndices', to_jsonb(g.selected_indices),
      'initialSelectedIndices', case
        when g.initial_selected_indices is not null then to_jsonb(g.initial_selected_indices)
        else null
      end,
      'changeCount', g.change_count,
      'answerChange', case
        when g.initial_selected_indices is null or cardinality(g.selected_indices) = 0
             or g.selected_indices = g.initial_selected_indices then null
        when g.initial_selected_indices = g.answer_indices and g.selected_indices <> g.answer_indices then 'right_to_wrong'
        when g.initial_selected_indices <> g.answer_indices and g.selected_indices = g.answer_indices then 'wrong_to_right'
        else 'wrong_to_wrong'
      end,
      'answerIndices', to_jsonb(g.answer_indices),
      'confidence', g.confidence,
      'marked', g.marked,
      'outcome', g.outcome,
      'elapsedMs', g.elapsed_ms,
      'targetSeconds', v_target_sec,
      'saved', g.saved,
      'note', g.note,
      'highlights', g.highlights,
      'tags', g.tags,
      'flashcardCount', g.flashcard_count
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
        v.body->>'conceptId' as concept_id,
        cs.summary as concept_summary,
        v.body,
        coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
        coalesce(c.subject, 'General') as subject,
        st.basis as review_basis,
        ra.reviewed_at,
        coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
        case
          when ma.initial_selected_indices is not null and cardinality(ma.initial_selected_indices) > 0
            then ma.initial_selected_indices
          else null
        end as initial_selected_indices,
        coalesce(ma.change_count, 0) as change_count,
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
        case
          when qh.item_id is not null
            then jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
          else null
        end as highlights,
        coalesce((
          select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
          from traps.saved_item_tags sit
          where sit.student_id = v_session.student_id and sit.item_id = u.item_id
        ), '[]'::jsonb) as tags,
        (
          select count(*)::int from traps.flashcards fc
          where fc.student_id = v_session.student_id and fc.source_item_id = u.item_id
        ) as flashcard_count
      from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
      join gate.versions v on v.id = u.version_id
      left join traps.concepts c on c.concept_id = v.body->>'conceptId'
      left join lateral (
        select jsonb_build_object(
          'title', coalesce(nullif(btrim(n.body->>'title'), ''), c.title),
          'core', coalesce(n.body->>'core', ''),
          'trap', coalesce(n.body->>'trap', '')
        ) as summary
        from traps.published_items() n
        where n.kind = 'note' and n.concept_id = v.body->>'conceptId'
        order by n.item_id
        limit 1
      ) cs on true
      left join (
        select s.id, s.basis
        from gate.status s
        where s.id = any(v_session.item_ids)
      ) st on st.id = u.item_id
      left join (
        select r.version_id, max(r.created_at) as reviewed_at
        from gate.reviews r
        where r.version_id = any(v_session.version_ids)
          and r.decision = 'approve'
        group by r.version_id
      ) ra on ra.version_id = u.version_id
      left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
      left join traps.saved_items si on si.student_id = v_session.student_id and si.item_id = u.item_id
      left join traps.question_notes qn on qn.student_id = v_session.student_id and qn.item_id = u.item_id
      left join traps.question_highlights qh
        on qh.student_id = v_session.student_id
        and qh.item_id = u.item_id
        and qh.version_id = u.version_id
    ) g
  ), '[]'::jsonb);
end;
$$;

create or replace function traps.answer(
  p_item uuid,
  p_version uuid,
  p_choices int[],
  p_confidence text,
  p_mode text,
  p_key uuid,
  p_elapsed_ms int,
  p_custom_run_id uuid,
  p_resume_hash text,
  p_resume_item_id uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_res record;
  v_contrast jsonb := null;
  v_custom_run_updated boolean := false;
  v_concept_summary jsonb := null;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;

  if p_custom_run_id is null then
    if p_resume_hash is not null or p_resume_item_id is not null then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
  else
    if (p_resume_hash is null) <> (p_resume_item_id is null) then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
    if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
  end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  select * into v_res
  from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms);

  if p_custom_run_id is not null then
    if v_res.o_inserted then
      update traps.custom_runs
      set resume_hash = coalesce(p_resume_hash, resume_hash),
          resume_item_id = coalesce(p_resume_item_id, resume_item_id),
          answered_count = answered_count + 1,
          correct_count = correct_count + case when v_res.o_correct then 1 else 0 end,
          updated_at = clock_timestamp()
      where id = p_custom_run_id
        and student_id = v_student
        and dismissed_at is null
        and status = 'active';
      v_custom_run_updated := found;
    else
      v_custom_run_updated := exists(
        select 1 from traps.custom_runs
        where id = p_custom_run_id
          and student_id = v_student
          and dismissed_at is null
          and status = 'active'
      );
    end if;
  end if;

  if not v_res.o_correct then
    v_contrast := traps.contrast_card_after_misses(v_res.o_concept_id);
  end if;

  select jsonb_build_object(
    'title', coalesce(nullif(btrim(n.body->>'title'), ''), c.title),
    'core', coalesce(n.body->>'core', ''),
    'trap', coalesce(n.body->>'trap', '')
  )
  into v_concept_summary
  from traps.published_items() n
  left join traps.concepts c on c.concept_id = n.concept_id
  where n.kind = 'note' and n.concept_id = v_res.o_concept_id
  order by n.item_id
  limit 1;

  return jsonb_build_object(
    'versionId', p_version,
    'correct', v_res.o_correct,
    'answerIndex', case when cardinality(v_res.o_answer_indices) = 1 then v_res.o_answer_indices[1] end,
    'answerIndices', v_res.o_answer_indices,
    'dueOn', v_res.o_due_on,
    'cleared', v_res.o_cleared,
    'conceptId', v_res.o_concept_id,
    'conceptSummary', v_concept_summary,
    'leech', v_res.o_leech,
    'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
      from jsonb_array_elements(v_res.o_pub_body->'options') with ordinality as o(opt, ord)),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('label', s.a->>'label', 'url', s.a->>'url') order by s.ord)
      from (
        select a, ord from jsonb_array_elements(
          case when jsonb_typeof(v_res.o_pub_body->'anchors') = 'array' then v_res.o_pub_body->'anchors' else '[]'::jsonb end
        ) with ordinality x(a, ord)
        where jsonb_typeof(a->'url') = 'string' and a->>'url' like 'https://%' order by ord limit 8
      ) s), '[]'::jsonb),
    'optionShares', traps.version_option_shares(p_version),
    'findings', traps.version_findings(p_version),
    'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
    'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item),
    'highlights', (
      select jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
      from traps.question_highlights qh
      where qh.student_id = v_student and qh.item_id = p_item and qh.version_id = p_version
    ),
    'tags', coalesce((
      select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
      from traps.saved_item_tags sit
      where sit.student_id = v_student and sit.item_id = p_item
    ), '[]'::jsonb),
    'flashcardCount', (
      select count(*)::int from traps.flashcards fc
      where fc.student_id = v_student and fc.source_item_id = p_item
    ),
    'contrastCard', v_contrast,
    'customRunUpdated', v_custom_run_updated
  );
end;
$$;

create or replace function traps.set_prefs(
  p_exam text,
  p_show_marks boolean,
  p_reminder text,
  p_reminder_tz text default null,
  p_reminder_enabled boolean default null,
  p_reminder_channel text default null,
  p_daily_new_cap int default null,
  p_daily_review_cap int default null,
  p_desired_retention int default null,
  p_leech_threshold int default null,
  p_leech_action text default null,
  p_update_caps boolean default false,
  p_theme text default null,
  p_text_size text default null,
  p_focus_subjects text[] default null,
  p_update_focus_subjects boolean default false,
  p_new_review_mix text default null,
  p_review_sort_order text default null
) returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_enabled boolean;
  v_canonical constant text[] := array[
    'Anatomy','Physiology','Biochemistry','Pathology','Microbiology',
    'Pharmacology','Forensic Medicine','Community Medicine','ENT',
    'Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology',
    'Pediatrics','Orthopaedics','Dermatology','Psychiatry',
    'Anaesthesia','Radiology'
  ];
  v_focus text[] := null;
  v_should_update_focus boolean := coalesce(p_update_focus_subjects, false) or p_focus_subjects is not null;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_exam is null or p_exam not in ('neetpg', 'inicet') or p_show_marks is null
    or (p_reminder is not null and p_reminder !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    or (p_reminder_tz is not null and (length(trim(p_reminder_tz)) < 1 or length(trim(p_reminder_tz)) > 64))
    or (p_reminder_channel is not null and p_reminder_channel not in ('email', 'push'))
    or (p_daily_new_cap is not null and (p_daily_new_cap < 0 or p_daily_new_cap > 200))
    or (p_daily_review_cap is not null and (p_daily_review_cap < 1 or p_daily_review_cap > 500))
    or (p_desired_retention is not null and (p_desired_retention < 75 or p_desired_retention > 95))
    or (p_leech_threshold is not null and (p_leech_threshold < 2 or p_leech_threshold > 20))
    or (p_leech_action is not null and p_leech_action not in ('warn', 'suspend', 'off'))
    or (p_theme is not null and p_theme not in ('system', 'light', 'dark'))
    or (p_text_size is not null and p_text_size not in ('s', 'm', 'l'))
    or (p_new_review_mix is not null and p_new_review_mix not in ('due_first', 'new_first', 'interleave'))
    or (p_review_sort_order is not null and p_review_sort_order not in ('due_date', 'shortest_interval', 'most_lapsed', 'most_overdue')) then
    raise exception 'invalid preferences' using errcode = '22023';
  end if;

  if v_should_update_focus and p_focus_subjects is not null then
    if exists (
      select 1 from unnest(p_focus_subjects) as s(val)
      where s.val is null or not (s.val = any(v_canonical))
    ) then
      raise exception 'invalid focus subjects' using errcode = '22023';
    end if;

    select array_agg(c.val order by c.ord)
    into v_focus
    from unnest(v_canonical) with ordinality as c(val, ord)
    where c.val = any(p_focus_subjects);

    if v_focus is null or cardinality(v_focus) = 0 or cardinality(v_focus) = cardinality(v_canonical) then
      v_focus := null;
    end if;
  end if;

  v_enabled := case
    when p_reminder is null then false
    else p_reminder_enabled
  end;

  insert into traps.prefs (
    student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
    daily_new_cap, daily_review_cap, desired_retention, leech_threshold, leech_action,
    theme, text_size, focus_subjects, new_review_mix, review_sort_order
  )
  values (
    gate.actor(),
    p_exam,
    p_show_marks,
    p_reminder,
    coalesce(nullif(trim(p_reminder_tz), ''), 'Asia/Kolkata'),
    coalesce(v_enabled, false),
    coalesce(p_reminder_channel, 'email'),
    p_daily_new_cap::smallint,
    p_daily_review_cap::smallint,
    coalesce(p_desired_retention, 90)::smallint,
    coalesce(p_leech_threshold, 8)::smallint,
    coalesce(p_leech_action, 'suspend'),
    coalesce(p_theme, 'system'),
    coalesce(p_text_size, 'm'),
    case when v_should_update_focus then v_focus else null end,
    coalesce(p_new_review_mix, 'due_first'),
    coalesce(p_review_sort_order, 'due_date')
  )
  on conflict (student_id) do update set
    exam = excluded.exam,
    show_marks = excluded.show_marks,
    reminder = excluded.reminder,
    reminder_tz = coalesce(nullif(trim(p_reminder_tz), ''), traps.prefs.reminder_tz),
    reminder_enabled = case
      when excluded.reminder is null then false
      when p_reminder_enabled is not null then p_reminder_enabled
      else traps.prefs.reminder_enabled
    end,
    reminder_channel = coalesce(p_reminder_channel, traps.prefs.reminder_channel),
    daily_new_cap = case
      when p_update_caps then p_daily_new_cap::smallint
      else coalesce(p_daily_new_cap::smallint, traps.prefs.daily_new_cap)
    end,
    daily_review_cap = case
      when p_update_caps then p_daily_review_cap::smallint
      else coalesce(p_daily_review_cap::smallint, traps.prefs.daily_review_cap)
    end,
    desired_retention = coalesce(p_desired_retention::smallint, traps.prefs.desired_retention),
    leech_threshold = coalesce(p_leech_threshold::smallint, traps.prefs.leech_threshold),
    leech_action = coalesce(p_leech_action, traps.prefs.leech_action),
    theme = coalesce(p_theme, traps.prefs.theme),
    text_size = coalesce(p_text_size, traps.prefs.text_size),
    focus_subjects = case
      when v_should_update_focus then v_focus
      else traps.prefs.focus_subjects
    end,
    new_review_mix = coalesce(p_new_review_mix, traps.prefs.new_review_mix),
    review_sort_order = coalesce(p_review_sort_order, traps.prefs.review_sort_order);
end;
$$;

create or replace function traps.daily_set(p_extra boolean) returns jsonb
language plpgsql security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_done int;
  v_done_reviews int;
  v_done_new int;
  v_left int;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_s1 bigint;
  v_s2 bigint;
  v_reserved uuid[];
  v_excluded uuid[];
  v_focus_subjects text[];
  v_subject_rank text[];
  v_plan record;
  v_daily_size int;
  v_review_cap int;
  v_review_cap_hit boolean := false;
  v_new_cap_hit boolean := false;
  v_new_review_mix text := 'due_first';
  v_review_sort_order text := 'due_date';
  v_due_items jsonb := '[]'::jsonb;
  v_due int := 0;
  v_need int;
  v_has_open_traps boolean := false;
  v_stage1_items jsonb := '[]'::jsonb;
  v_stage1_count int := 0;
  v_stage2_items jsonb := '[]'::jsonb;
  v_stage2_count int := 0;
  v_stage2_need int;
  v_overflow_need int;
  v_overflow_items jsonb := '[]'::jsonb;
  v_overflow_count int := 0;
  v_all_due jsonb := '[]'::jsonb;
  v_all_fresh jsonb := '[]'::jsonb;
  v_due_total int := 0;
  v_fresh_total int := 0;
  v_combined_items jsonb := '[]'::jsonb;
  v_total_items int := 0;
  v_empty_reason text := null;
  v_focus_shortfall boolean := false;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_day := traps.today();
  v_start := v_day::timestamp at time zone 'Asia/Kolkata';
  v_end := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select
    coalesce(p.new_review_mix, 'due_first'),
    coalesce(p.review_sort_order, 'due_date')
  into v_new_review_mix, v_review_sort_order
  from traps.prefs p
  where p.student_id = v_student;
  if not found then
    v_new_review_mix := 'due_first';
    v_review_sort_order := 'due_date';
  end if;

  select * into v_plan from traps.adaptive_daily_plan(v_student);
  v_daily_size := v_plan.daily_target;

  -- Split today's daily attempts into reviews vs new items using index-backed lookups.
  -- Ignore cram attempts so cram sessions never affect daily caps or review classification.
  select
    count(*)::int,
    count(*) filter (
      where exists (
        select 1 from traps.attempts prev
        where prev.student_id = v_student
          and prev.item_id = a.item_id
          and prev.mode <> 'cram'
          and (prev.created_at < a.created_at or (prev.created_at = a.created_at and prev.id < a.id))
      )
      or (
        coalesce(s.reps, 0) + coalesce(s.lapses, 0) > 1
        and not exists (
          select 1 from traps.attempts later
          where later.student_id = v_student
            and later.item_id = a.item_id
            and later.mode <> 'cram'
            and (later.created_at > a.created_at or (later.created_at = a.created_at and later.id > a.id))
        )
      )
    )::int
  into v_done, v_done_reviews
  from traps.attempts a
  left join traps.item_schedule s
    on s.student_id = v_student and s.item_id = a.item_id
  where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_start and a.created_at < v_end;

  v_done_new := v_done - v_done_reviews;
  v_review_cap_hit := not p_extra
    and v_plan.explicit_review_cap is not null
    and v_done_reviews >= v_plan.explicit_review_cap;
  v_new_cap_hit := not p_extra
    and v_plan.explicit_new_cap is not null
    and v_done_new >= v_plan.explicit_new_cap;

  v_left := case when p_extra then traps.daily_size() else greatest(v_daily_size - v_done, 0) end;
  if v_left = 0 then
    v_empty_reason := case
      when not p_extra and coalesce(v_plan.is_rest_day, false) then 'rest_day'
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'daily_target_done'
    end;
    return jsonb_build_object(
      'items', '[]'::jsonb,
      'due', 0,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', v_empty_reason
    );
  end if;

  v_s1 := hashtextextended(v_student::text, 1);
  v_s2 := hashtextextended(v_student::text, 2);

  select d.item_ids into v_reserved
  from traps.diagnostics d
  where d.student_id = v_student and d.kind = 'baseline' and d.finished_at is null;
  if v_reserved is null then
    v_reserved := '{}'::uuid[];
  end if;

  v_review_cap := case
    when p_extra then v_left
    when v_plan.explicit_review_cap is not null then least(v_left, greatest(0, v_plan.explicit_review_cap - v_done_reviews))
    when v_plan.has_plan then least(v_left, v_plan.review_target)
    else v_left
  end;

  -- Due-only fast path: pick up to v_review_cap eligible due reviews across ALL subjects,
  -- ordered by review_sort_order.
  if v_review_cap > 0 then
    with due_pick as materialized (
      select p.item_id, p.concept_id,
        case v_review_sort_order
          when 'shortest_interval' then s.interval_days::numeric
          when 'most_lapsed' then -(s.lapses::numeric)
          when 'most_overdue' then -((v_day - s.due_on)::numeric / greatest(s.interval_days, 1)::numeric)
          else 0::numeric
        end as k_num,
        s.due_on as k_date,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.mode <> 'cram'
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k_num, k_date, h1, h2, p.item_id
      limit v_review_cap
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k_num, k.k_date, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_due_items, v_due
    from due_pick k
    join traps.question_views(array(select item_id from due_pick)) qv on qv.item_id = k.item_id;
  end if;

  if v_due = v_left then
    return jsonb_build_object(
      'items', v_due_items,
      'due', v_due,
      'fresh', 0,
      'doneToday', v_done,
      'doneReviewsToday', v_done_reviews,
      'doneNewToday', v_done_new,
      'size', v_daily_size,
      'extra', p_extra,
      'emptyReason', null
    );
  end if;

  v_need := v_left - v_due;
  if not p_extra and v_plan.explicit_new_cap is not null then
    v_need := least(v_need, greatest(0, v_plan.explicit_new_cap - v_done_new));
  end if;

  if v_need > 0 then
    select case when cardinality(p.focus_subjects) > 0 then p.focus_subjects else null end
    into v_focus_subjects
    from traps.prefs p
    where p.student_id = v_student;

    select exists (
      select 1 from traps.student_concepts sc
      where sc.student_id = v_student and sc.cleared_at is null
    ) into v_has_open_traps;

    select coalesce(array_agg(ex.item_id), '{}'::uuid[])
    into v_excluded
    from (
      select s.item_id from traps.item_schedule s where s.student_id = v_student
      union
      select a.item_id from traps.attempts a where a.student_id = v_student and a.mode <> 'cram'
      union
      select def.item_id from traps.item_deferrals def
      where def.student_id = v_student
        and (def.suspended_at is not null or def.buried_until > v_day)
      union
      select u.item_id from unnest(v_reserved) as u(item_id) where u.item_id is not null
    ) ex;

    -- Filter v_subject_rank to focus_subjects (when active) before Stage 1 and Stage 2
    -- lateral joins so both stages stay within existing query latency budgets.
    select coalesce(
      array_agg(sr.subject order by sr.acc, sr.attempts, sr.subject),
      '{}'::text[]
    )
    into v_subject_rank
    from (
      select c.subject,
        coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5) as acc,
        count(a.id) as attempts
      from traps.concepts c
      left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
      where v_focus_subjects is null or c.subject = any(v_focus_subjects)
      group by c.subject
    ) sr;

    -- Stage 1: open-trap concepts only, bounded to at most v_need items per subject.
    if v_has_open_traps and cardinality(v_subject_rank) > 0 then
      with trap_subjects as (
        select distinct sr.subject, sr.r
        from traps.student_concepts sc
        join traps.concepts c on c.concept_id = sc.concept_id
        join unnest(v_subject_rank) with ordinality as sr(subject, r) on sr.subject = c.subject
        where sc.student_id = v_student and sc.cleared_at is null
      ),
      bounded as (
        select t.item_id, t.concept_id, ts.subject, ts.r, t.h1, t.h2
        from trap_subjects ts
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.student_concepts sc
          join traps.concepts c on c.concept_id = sc.concept_id
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where sc.student_id = v_student
            and sc.cleared_at is null
            and c.subject = ts.subject
            and p.item_id != all(v_excluded)
          order by h1, h2, p.item_id
          limit v_need
        ) t
      ),
      ranked as (
        select b.item_id, b.concept_id,
          row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
          b.h1, b.h2
        from bounded b
      ),
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage1_items, v_stage1_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;

    -- Stage 2: non-trap concepts only when Stage 1 yields fewer than v_need items,
    -- bounded to at most v_stage2_need items per subject in subject_rank order.
    if v_stage1_count < v_need and cardinality(v_subject_rank) > 0 then
      v_stage2_need := v_need - v_stage1_count;

      with bounded as (
        select t.item_id, t.concept_id, sr.subject, sr.r, t.h1, t.h2
        from unnest(v_subject_rank) with ordinality as sr(subject, r)
        cross join lateral (
          select p.item_id, p.concept_id,
            uuid_hash_extended(p.item_id, v_s1) as h1,
            uuid_hash_extended(p.item_id, v_s2) as h2
          from traps.concepts c
          join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
          where c.subject = sr.subject
            and not exists (select 1 from traps.student_concepts sc
              where sc.student_id = v_student and sc.concept_id = c.concept_id and sc.cleared_at is null)
            and p.item_id != all(v_excluded)
          order by h1, h2, p.item_id
          limit v_stage2_need
        ) t
      ),
      ranked as (
        select b.item_id, b.concept_id,
          row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id)::int * 100 + b.r::int as k2,
          b.h1, b.h2
        from bounded b
      ),
      pick as materialized (
        select r.item_id, r.concept_id, r.k2, r.h1, r.h2
        from ranked r
        order by r.k2, r.h1, r.h2, r.item_id
        limit v_stage2_need
      )
      select
        coalesce(jsonb_agg(qv.view order by k.k2, k.h1, k.h2, k.item_id), '[]'::jsonb),
        count(*)::int
      into v_stage2_items, v_stage2_count
      from pick k
      join traps.question_views(array(select item_id from pick)) qv on qv.item_id = k.item_id;
    end if;

    v_focus_shortfall := v_focus_subjects is not null and (v_stage1_count + v_stage2_count) < v_need;
  end if;

  -- Overflow due reviews across ALL subjects when no explicit review cap is set, in the
  -- same review_sort_order as due_pick.
  v_overflow_need := v_left - v_due - v_stage1_count - v_stage2_count;
  if v_overflow_need > 0
     and (p_extra or v_plan.explicit_review_cap is null)
     and v_review_cap < v_left
     and v_due = v_review_cap then
    with due_overflow as materialized (
      select p.item_id, p.concept_id,
        case v_review_sort_order
          when 'shortest_interval' then s.interval_days::numeric
          when 'most_lapsed' then -(s.lapses::numeric)
          when 'most_overdue' then -((v_day - s.due_on)::numeric / greatest(s.interval_days, 1)::numeric)
          else 0::numeric
        end as k_num,
        s.due_on as k_date,
        uuid_hash_extended(p.item_id, v_s1) as h1,
        uuid_hash_extended(p.item_id, v_s2) as h2
      from traps.item_schedule s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      where s.student_id = v_student and s.due_on <= v_day
        and not exists (select 1 from traps.item_deferrals def
          where def.student_id = v_student and def.item_id = s.item_id
            and (def.suspended_at is not null or def.buried_until > v_day))
        and not exists (select 1 from traps.attempts a
          where a.student_id = v_student and a.created_at >= v_start and a.created_at < v_end
            and a.mode <> 'cram'
            and a.item_id = s.item_id)
        and not (s.item_id = any(v_reserved))
      order by k_num, k_date, h1, h2, p.item_id
      offset v_review_cap
      limit v_overflow_need
    )
    select
      coalesce(jsonb_agg(qv.view order by k.k_num, k.k_date, k.h1, k.h2, k.item_id), '[]'::jsonb),
      count(*)::int
    into v_overflow_items, v_overflow_count
    from due_overflow k
    join traps.question_views(array(select item_id from due_overflow)) qv on qv.item_id = k.item_id;
  end if;

  v_due_total := v_due + v_overflow_count;
  v_fresh_total := v_stage1_count + v_stage2_count;
  v_total_items := v_due_total + v_fresh_total;
  if v_total_items = 0 then
    v_empty_reason := case
      when v_review_cap_hit or v_new_cap_hit then 'cap_reached'
      else 'no_items_available'
    end;
  end if;

  v_all_due := v_due_items || v_overflow_items;
  v_all_fresh := v_stage1_items || v_stage2_items;

  if v_new_review_mix = 'new_first' then
    v_combined_items := v_all_fresh || v_all_due;
  elsif v_new_review_mix = 'interleave' and v_due_total > 0 and v_fresh_total > 0 then
    select coalesce(jsonb_agg(e.val order by e.pos, e.pool_rank, e.ord), '[]'::jsonb)
    into v_combined_items
    from (
      select val, ((ord - 0.5)::numeric / v_due_total::numeric) as pos, 0 as pool_rank, ord
      from jsonb_array_elements(v_all_due) with ordinality as d(val, ord)
      union all
      select val, ((ord - 0.5)::numeric / v_fresh_total::numeric) as pos, 1 as pool_rank, ord
      from jsonb_array_elements(v_all_fresh) with ordinality as f(val, ord)
    ) e;
  else
    v_combined_items := v_all_due || v_all_fresh;
  end if;

  return jsonb_build_object(
    'items', v_combined_items,
    'due', v_due_total,
    'fresh', v_fresh_total,
    'doneToday', v_done,
    'doneReviewsToday', v_done_reviews,
    'doneNewToday', v_done_new,
    'size', v_daily_size,
    'extra', p_extra,
    'emptyReason', v_empty_reason
  ) || case when v_focus_shortfall then jsonb_build_object('focusShortfall', true) else '{}'::jsonb end;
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
    'schemaVersion', 1,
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
    'questionHighlights', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qh.item_id,
        'versionId', qh.version_id,
        'stem', qh.stem_ranges,
        'rationales', qh.rationale_ranges,
        'createdAt', qh.created_at,
        'updatedAt', qh.updated_at
      ) order by qh.updated_at desc, qh.item_id, qh.version_id)
      from traps.question_highlights qh where qh.student_id = v_student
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
    'flashcardDecks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', fd.id,
        'name', fd.name,
        'createdAt', fd.created_at,
        'updatedAt', fd.updated_at
      ) order by fd.created_at asc, fd.id asc)
      from traps.flashcard_decks fd where fd.student_id = v_student
    ), '[]'::jsonb),
    'flashcards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', fc.id,
        'deckId', fc.deck_id,
        'cardType', fc.card_type,
        'front', fc.front,
        'back', fc.back,
        'sourceItemId', fc.source_item_id,
        'sourceSubject', fc.source_subject,
        'sourceTitle', fc.source_title,
        'intervalDays', fc.interval_days,
        'dueOn', to_char(fc.due_on, 'YYYY-MM-DD'),
        'reps', fc.reps,
        'lapses', fc.lapses,
        'lastReviewedAt', fc.last_reviewed_at,
        'createdAt', fc.created_at,
        'updatedAt', fc.updated_at
      ) order by fc.created_at asc, fc.id asc)
      from traps.flashcards fc where fc.student_id = v_student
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
        'weeklySchedule', to_jsonb(p.weekly_schedule),
        'dailyNewCap', p.daily_new_cap,
        'dailyReviewCap', p.daily_review_cap,
        'desiredRetention', p.desired_retention,
        'leechThreshold', p.leech_threshold,
        'leechAction', p.leech_action,
        'theme', p.theme,
        'textSize', p.text_size,
        'newReviewMix', p.new_review_mix,
        'reviewSortOrder', p.review_sort_order,
        'focusSubjects', to_jsonb(p.focus_subjects),
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

create or replace function traps.restore_my_data(
  p_payload jsonb,
  p_mode text default 'merge',
  p_dry_run boolean default true
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_schema_version int;
  v_has_domain boolean := false;
  v_prefs jsonb;
  v_prefs_count int := 0;

  -- Validated preference fields
  v_exam text := 'neetpg';
  v_show_marks boolean := false;
  v_reminder text := null;
  v_reminder_tz text := 'Asia/Kolkata';
  v_reminder_enabled boolean := false;
  v_reminder_channel text := 'email';
  v_target_sitting date := null;
  v_daily_minutes int := 60;
  v_weekly_schedule smallint[] := null;
  v_weekly_sum int := 0;
  v_weekly_day int;
  v_daily_new_cap int := null;
  v_daily_review_cap int := null;
  v_desired_retention int := 90;
  v_leech_threshold int := 8;
  v_leech_action text := 'suspend';
  v_theme text := 'system';
  v_text_size text := 'm';
  v_focus_subjects text[] := null;
  v_new_review_mix text := 'due_first';
  v_review_sort_order text := 'due_date';
  v_onboarding_started_at timestamptz := null;
  v_onboarding_completed_at timestamptz := null;
  v_onboarding_skipped_at timestamptz := null;

  -- Domain arrays
  v_gt_logs jsonb;
  v_entries jsonb;
  v_student_concepts jsonb;
  v_attempts jsonb;
  v_schedule jsonb;
  v_diagnostics jsonb;
  v_question_notes jsonb;
  v_question_highlights jsonb;
  v_bookmark_tags jsonb;
  v_saved_item_tags jsonb;
  v_flashcard_decks jsonb;
  v_flashcards jsonb;

  -- Counters
  c_gt_logs int := 0;
  c_entries int := 0;
  c_student_concepts int := 0;
  c_attempts int := 0;
  c_schedule int := 0;
  c_diagnostics int := 0;
  c_question_notes int := 0;
  c_question_highlights int := 0;
  c_bookmark_tags int := 0;
  c_saved_item_tags int := 0;
  c_flashcard_decks int := 0;
  c_flashcards int := 0;

  s_entries int := 0;
  s_student_concepts int := 0;
  s_attempts int := 0;
  s_schedule int := 0;
  s_diagnostics int := 0;
  s_question_notes int := 0;
  s_question_highlights int := 0;
  s_saved_item_tags int := 0;

  v_retired_items text[] := '{}';
  v_retired_concepts text[] := '{}';

  -- Loop variables
  rec jsonb;
  v_old_id uuid;
  v_new_id uuid;
  v_owner uuid;
  v_gt_id uuid;
  v_mapped_gt_id uuid;
  v_item_id uuid;
  v_version_id uuid;
  v_concept_id text;
  v_not_listed_subject text;
  v_question_no text;
  v_key_disputed boolean;
  v_created_at timestamptz;
  v_updated_at timestamptz;
  v_taken_on date;
  v_next_gt_on date;
  v_answered int;
  v_flagged int;
  v_platform text;
  v_name text;
  v_request_key uuid;
  v_first_logged_at timestamptz;
  v_times_logged int;
  v_cleared_at timestamptz;
  v_chosen int;
  v_correct boolean;
  v_confidence text;
  v_attempt_mode text;
  v_miss_reason text;
  v_choice_indices int[];
  v_result_due_on date;
  v_result_cleared boolean;
  v_elapsed_ms int;
  v_interval_days int;
  v_due_on date;
  v_reps int;
  v_lapses int;
  v_last_at timestamptz;
  v_diag_kind text;
  v_diag_started_at timestamptz;
  v_diag_finished_at timestamptz;
  v_raw_item_ids uuid[];
  v_raw_version_ids uuid[];
  v_filtered_item_ids uuid[];
  v_filtered_version_ids uuid[];
  v_idx int;
  v_note text;
  v_stem_ranges jsonb;
  v_rationale_ranges jsonb;
  v_tag_label text;
  v_tag_key text;
  v_mapped_tag_id uuid;
  v_existing_tag_id uuid;
  v_exists boolean;

  -- In-memory ID maps (old uuid text -> new uuid text)
  v_gt_map jsonb := '{}'::jsonb;
  v_tag_map jsonb := '{}'::jsonb;
  v_deck_map jsonb := '{}'::jsonb;

  -- Flashcard loop variables
  v_deck_name text;
  v_deck_id uuid;
  v_card_type text;
  v_front text;
  v_back text;
  v_last_reviewed_at timestamptz;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_mode is null or p_mode not in ('merge', 'replace', 'settings') then
    raise exception 'invalid restore mode' using errcode = '22023';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid backup payload' using errcode = '22023';
  end if;

  -- Accept schemaVersion = 1 or legacy unversioned (omitted/null)
  if p_payload ? 'schemaVersion' and p_payload->'schemaVersion' <> 'null'::jsonb then
    if jsonb_typeof(p_payload->'schemaVersion') <> 'number'
       or (p_payload->>'schemaVersion') !~ '^[0-9]+$' then
      raise exception 'unsupported backup schema version' using errcode = '22023';
    end if;
    v_schema_version := (p_payload->>'schemaVersion')::int;
    if v_schema_version <> 1 then
      raise exception 'unsupported backup schema version' using errcode = '22023';
    end if;
  else
    v_schema_version := null;
  end if;

  -- Require at least one recognized domain key
  if (p_payload ? 'gtLogs') or (p_payload ? 'entries') or (p_payload ? 'studentConcepts')
     or (p_payload ? 'attempts') or (p_payload ? 'schedule') or (p_payload ? 'diagnostics')
     or (p_payload ? 'questionNotes') or (p_payload ? 'questionHighlights')
     or (p_payload ? 'bookmarkTags') or (p_payload ? 'savedItemTags')
     or (p_payload ? 'flashcardDecks') or (p_payload ? 'flashcards')
     or (p_payload ? 'prefs') then
    v_has_domain := true;
  end if;

  if not v_has_domain then
    raise exception 'invalid backup payload' using errcode = '22023';
  end if;

  v_student := gate.actor();

  -- Validate domain container types
  v_gt_logs := coalesce(p_payload->'gtLogs', '[]'::jsonb);
  v_entries := coalesce(p_payload->'entries', '[]'::jsonb);
  v_student_concepts := coalesce(p_payload->'studentConcepts', '[]'::jsonb);
  v_attempts := coalesce(p_payload->'attempts', '[]'::jsonb);
  v_schedule := coalesce(p_payload->'schedule', '[]'::jsonb);
  v_diagnostics := coalesce(p_payload->'diagnostics', '[]'::jsonb);
  v_question_notes := coalesce(p_payload->'questionNotes', '[]'::jsonb);
  v_question_highlights := coalesce(p_payload->'questionHighlights', '[]'::jsonb);
  v_bookmark_tags := coalesce(p_payload->'bookmarkTags', '[]'::jsonb);
  v_saved_item_tags := coalesce(p_payload->'savedItemTags', '[]'::jsonb);
  v_flashcard_decks := coalesce(p_payload->'flashcardDecks', '[]'::jsonb);
  v_flashcards := coalesce(p_payload->'flashcards', '[]'::jsonb);

  if jsonb_typeof(v_gt_logs) <> 'array'
     or jsonb_typeof(v_entries) <> 'array'
     or jsonb_typeof(v_student_concepts) <> 'array'
     or jsonb_typeof(v_attempts) <> 'array'
     or jsonb_typeof(v_schedule) <> 'array'
     or jsonb_typeof(v_diagnostics) <> 'array'
     or jsonb_typeof(v_question_notes) <> 'array'
     or jsonb_typeof(v_question_highlights) <> 'array'
     or jsonb_typeof(v_bookmark_tags) <> 'array'
     or jsonb_typeof(v_saved_item_tags) <> 'array'
     or jsonb_typeof(v_flashcard_decks) <> 'array'
     or jsonb_typeof(v_flashcards) <> 'array' then
    raise exception 'invalid backup payload' using errcode = '22023';
  end if;

  -- Validate all 22 preferences fields against traps.set_prefs / traps.prefs rules
  v_prefs := p_payload->'prefs';
  if v_prefs is not null and v_prefs <> 'null'::jsonb then
    if jsonb_typeof(v_prefs) <> 'object' then
      raise exception 'invalid preferences' using errcode = '22023';
    end if;

    -- Count recognized preference keys present
    select count(*)::int into v_prefs_count
    from unnest(array[
      'exam','showMarks','reminder','reminderTz','reminderEnabled','reminderChannel',
      'targetSitting','dailyMinutes','weeklySchedule','dailyNewCap','dailyReviewCap',
      'desiredRetention','leechThreshold','leechAction','theme','textSize',
      'onboardingStartedAt','onboardingCompletedAt','onboardingSkippedAt',
      'focusSubjects','newReviewMix','reviewSortOrder'
    ]) as k
    where v_prefs ? k;

    if v_prefs ? 'exam' and v_prefs->'exam' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'exam') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_exam := v_prefs->>'exam';
    end if;

    if v_prefs ? 'showMarks' and v_prefs->'showMarks' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'showMarks') <> 'boolean' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_show_marks := (v_prefs->>'showMarks')::boolean;
    end if;

    if v_prefs ? 'reminder' and v_prefs->'reminder' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminder') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder := v_prefs->>'reminder';
    end if;

    if v_prefs ? 'reminderTz' and v_prefs->'reminderTz' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminderTz') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder_tz := btrim(v_prefs->>'reminderTz');
    end if;

    if v_prefs ? 'reminderEnabled' and v_prefs->'reminderEnabled' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminderEnabled') <> 'boolean' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder_enabled := (v_prefs->>'reminderEnabled')::boolean;
    end if;

    if v_prefs ? 'reminderChannel' and v_prefs->'reminderChannel' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'reminderChannel') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_reminder_channel := v_prefs->>'reminderChannel';
    end if;

    if v_prefs ? 'targetSitting' and v_prefs->'targetSitting' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'targetSitting') <> 'string'
         or (v_prefs->>'targetSitting') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_target_sitting := (v_prefs->>'targetSitting')::date;
    end if;

    if v_prefs ? 'dailyMinutes' and v_prefs->'dailyMinutes' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'dailyMinutes') <> 'number'
         or (v_prefs->>'dailyMinutes') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_daily_minutes := (v_prefs->>'dailyMinutes')::int;
    end if;

    if v_prefs ? 'weeklySchedule' and v_prefs->'weeklySchedule' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'weeklySchedule') <> 'array'
         or jsonb_array_length(v_prefs->'weeklySchedule') <> 7 then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_weekly_schedule := '{}';
      v_weekly_sum := 0;
      for v_idx in 0..6 loop
        if jsonb_typeof((v_prefs->'weeklySchedule')->v_idx) <> 'number'
           or ((v_prefs->'weeklySchedule')->>v_idx) !~ '^-?[0-9]+$' then
          raise exception 'invalid preferences' using errcode = '22023';
        end if;
        v_weekly_day := ((v_prefs->'weeklySchedule')->>v_idx)::int;
        if v_weekly_day <> 0 and (v_weekly_day < 15 or v_weekly_day > 360) then
          raise exception 'invalid preferences' using errcode = '22023';
        end if;
        v_weekly_sum := v_weekly_sum + v_weekly_day;
        v_weekly_schedule := array_append(v_weekly_schedule, v_weekly_day::smallint);
      end loop;
      if v_weekly_sum <= 0 then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
    end if;

    if v_prefs ? 'dailyNewCap' and v_prefs->'dailyNewCap' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'dailyNewCap') <> 'number'
         or (v_prefs->>'dailyNewCap') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_daily_new_cap := (v_prefs->>'dailyNewCap')::int;
    end if;

    if v_prefs ? 'dailyReviewCap' and v_prefs->'dailyReviewCap' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'dailyReviewCap') <> 'number'
         or (v_prefs->>'dailyReviewCap') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_daily_review_cap := (v_prefs->>'dailyReviewCap')::int;
    end if;

    if v_prefs ? 'desiredRetention' and v_prefs->'desiredRetention' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'desiredRetention') <> 'number'
         or (v_prefs->>'desiredRetention') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_desired_retention := (v_prefs->>'desiredRetention')::int;
    end if;

    if v_prefs ? 'leechThreshold' and v_prefs->'leechThreshold' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'leechThreshold') <> 'number'
         or (v_prefs->>'leechThreshold') !~ '^-?[0-9]+$' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_leech_threshold := (v_prefs->>'leechThreshold')::int;
    end if;

    if v_prefs ? 'leechAction' and v_prefs->'leechAction' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'leechAction') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_leech_action := v_prefs->>'leechAction';
    end if;

    if v_prefs ? 'theme' and v_prefs->'theme' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'theme') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_theme := v_prefs->>'theme';
    end if;

    if v_prefs ? 'textSize' and v_prefs->'textSize' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'textSize') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_text_size := v_prefs->>'textSize';
    end if;

    if v_prefs ? 'onboardingStartedAt' and v_prefs->'onboardingStartedAt' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'onboardingStartedAt') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_onboarding_started_at := (v_prefs->>'onboardingStartedAt')::timestamptz;
    end if;

    if v_prefs ? 'onboardingCompletedAt' and v_prefs->'onboardingCompletedAt' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'onboardingCompletedAt') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_onboarding_completed_at := (v_prefs->>'onboardingCompletedAt')::timestamptz;
    end if;

    if v_prefs ? 'onboardingSkippedAt' and v_prefs->'onboardingSkippedAt' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'onboardingSkippedAt') <> 'string' then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      v_onboarding_skipped_at := (v_prefs->>'onboardingSkippedAt')::timestamptz;
    end if;

    if v_prefs ? 'focusSubjects' and v_prefs->'focusSubjects' <> 'null'::jsonb then
      if jsonb_typeof(v_prefs->'focusSubjects') <> 'array'
         or jsonb_array_length(v_prefs->'focusSubjects') > 19 then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
      select array_agg(distinct f.val order by f.val) into v_focus_subjects
      from jsonb_array_elements_text(v_prefs->'focusSubjects') as f(val);
      if not (coalesce(v_focus_subjects, '{}'::text[]) <@ array[
        'Anatomy','Physiology','Biochemistry','Pathology','Microbiology',
        'Pharmacology','Forensic Medicine','Community Medicine','ENT',
        'Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology',
        'Pediatrics','Orthopaedics','Dermatology','Psychiatry',
        'Anaesthesia','Radiology'
      ]::text[]) then
        raise exception 'invalid preferences' using errcode = '22023';
      end if;
    end if;

    if v_prefs ? 'newReviewMix' and v_prefs->'newReviewMix' <> 'null'::jsonb then
      v_new_review_mix := v_prefs->>'newReviewMix';
    end if;

    if v_prefs ? 'reviewSortOrder' and v_prefs->'reviewSortOrder' <> 'null'::jsonb then
      v_review_sort_order := v_prefs->>'reviewSortOrder';
    end if;

    -- Range and enum checks matching traps.set_prefs and traps.prefs constraints
    if v_exam not in ('neetpg', 'inicet')
       or (v_reminder is not null and v_reminder !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
       or length(v_reminder_tz) < 1 or length(v_reminder_tz) > 64
       or v_reminder_channel not in ('email', 'push')
       or v_daily_minutes < 15 or v_daily_minutes > 360
       or (v_daily_new_cap is not null and (v_daily_new_cap < 0 or v_daily_new_cap > 200))
       or (v_daily_review_cap is not null and (v_daily_review_cap < 1 or v_daily_review_cap > 500))
       or v_desired_retention < 75 or v_desired_retention > 95
       or v_leech_threshold < 2 or v_leech_threshold > 20
       or v_leech_action not in ('warn', 'suspend', 'off')
       or v_theme not in ('system', 'light', 'dark')
       or v_text_size not in ('s', 'm', 'l')
       or v_new_review_mix not in ('due_first', 'new_first', 'interleave')
       or v_review_sort_order not in ('due_date', 'shortest_interval', 'most_lapsed', 'most_overdue') then
      raise exception 'invalid preferences' using errcode = '22023';
    end if;

    if v_reminder is null then
      v_reminder_enabled := false;
    end if;
  end if;

  -- In replace mode (when executing), wipe existing student data first inside this transaction
  if not p_dry_run and p_mode = 'replace' then
    perform traps.delete_my_data();
  end if;

  -- 1. Prefs (applies in all modes when prefs object is present)
  if not p_dry_run and v_prefs is not null and v_prefs <> 'null'::jsonb then
    insert into traps.prefs (
      student_id, exam, show_marks, reminder, reminder_tz, reminder_enabled, reminder_channel,
      target_sitting, daily_minutes, weekly_schedule, daily_new_cap, daily_review_cap,
      desired_retention, leech_threshold, leech_action, theme, text_size,
      onboarding_started_at, onboarding_completed_at, onboarding_skipped_at,
      focus_subjects, new_review_mix, review_sort_order
    )
    values (
      v_student, v_exam, v_show_marks, v_reminder, v_reminder_tz, v_reminder_enabled, v_reminder_channel,
      v_target_sitting, v_daily_minutes::smallint, v_weekly_schedule, v_daily_new_cap::smallint, v_daily_review_cap::smallint,
      v_desired_retention::smallint, v_leech_threshold::smallint, v_leech_action, v_theme, v_text_size,
      v_onboarding_started_at, v_onboarding_completed_at, v_onboarding_skipped_at,
      v_focus_subjects, v_new_review_mix, v_review_sort_order
    )
    on conflict (student_id) do update set
      exam = excluded.exam,
      show_marks = excluded.show_marks,
      reminder = excluded.reminder,
      reminder_tz = excluded.reminder_tz,
      reminder_enabled = excluded.reminder_enabled,
      reminder_channel = excluded.reminder_channel,
      target_sitting = excluded.target_sitting,
      daily_minutes = excluded.daily_minutes,
      weekly_schedule = excluded.weekly_schedule,
      daily_new_cap = excluded.daily_new_cap,
      daily_review_cap = excluded.daily_review_cap,
      desired_retention = excluded.desired_retention,
      leech_threshold = excluded.leech_threshold,
      leech_action = excluded.leech_action,
      theme = excluded.theme,
      text_size = excluded.text_size,
      onboarding_started_at = excluded.onboarding_started_at,
      onboarding_completed_at = excluded.onboarding_completed_at,
      onboarding_skipped_at = excluded.onboarding_skipped_at,
      -- A backup made before these settings existed leaves the current choice alone.
      focus_subjects = case when v_prefs ? 'focusSubjects' then excluded.focus_subjects else traps.prefs.focus_subjects end,
      new_review_mix = case when v_prefs ? 'newReviewMix' then excluded.new_review_mix else traps.prefs.new_review_mix end,
      review_sort_order = case when v_prefs ? 'reviewSortOrder' then excluded.review_sort_order else traps.prefs.review_sort_order end;
  end if;

  -- Settings-only mode stops here when executing (dry-run still computes all domain counts for preview)
  if not p_dry_run and p_mode = 'settings' then
    return jsonb_build_object(
      'dryRun', false,
      'mode', p_mode,
      'schemaVersion', v_schema_version,
      'counts', jsonb_build_object(
        'gtLogs', 0,
        'entries', 0,
        'studentConcepts', 0,
        'attempts', 0,
        'schedule', 0,
        'diagnostics', 0,
        'questionNotes', 0,
        'questionHighlights', 0,
        'bookmarkTags', 0,
        'savedItemTags', 0,
        'flashcardDecks', 0,
        'flashcards', 0,
        'prefs', v_prefs_count
      ),
      'skipped', jsonb_build_object(
        'total', 0,
        'entries', 0,
        'studentConcepts', 0,
        'attempts', 0,
        'schedule', 0,
        'diagnostics', 0,
        'questionNotes', 0,
        'questionHighlights', 0,
        'savedItemTags', 0,
        'retiredItems', '[]'::jsonb,
        'retiredConcepts', '[]'::jsonb
      )
    );
  end if;

  -- 2. gtLogs
  for rec in select value from jsonb_array_elements(v_gt_logs) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid gt log record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_platform := btrim(coalesce(rec->>'platform', ''));
    v_name := btrim(coalesce(rec->>'name', ''));
    v_taken_on := (rec->>'taken_on')::date;
    v_next_gt_on := nullif(rec->>'next_gt_on', '')::date;
    v_answered := case when rec ? 'answered' and rec->'answered' <> 'null'::jsonb then (rec->>'answered')::int else null end;
    v_flagged := case when rec ? 'flagged' and rec->'flagged' <> 'null'::jsonb then (rec->>'flagged')::int else null end;
    v_created_at := coalesce(nullif(rec->>'created_at', '')::timestamptz, now());
    v_request_key := nullif(rec->>'request_key', '')::uuid;

    if length(v_platform) < 1 or length(v_platform) > 40
       or length(v_name) < 1 or length(v_name) > 80
       or v_taken_on is null
       or (v_answered is not null and (v_answered < 0 or v_answered > 300))
       or (v_flagged is not null and (v_flagged < 0 or v_flagged > 300))
       or (v_flagged is not null and v_answered is not null and v_flagged > v_answered) then
      raise exception 'invalid gt log record' using errcode = '22023';
    end if;

    if p_dry_run then
      v_gt_map := v_gt_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      c_gt_logs := c_gt_logs + 1;
    else
      select g.student_id into v_owner from traps.gt_logs g where g.id = v_old_id;
      if v_owner = v_student then
        -- Already exists for this student in merge mode
        v_gt_map := v_gt_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      else
        v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
        -- Avoid request_key collision if re-importing
        if v_request_key is not null and exists (
          select 1 from traps.gt_logs where student_id = v_student and request_key = v_request_key
        ) then
          v_request_key := null;
        end if;
        insert into traps.gt_logs (id, student_id, platform, name, taken_on, next_gt_on, answered, flagged, created_at, request_key)
        values (v_new_id, v_student, v_platform, v_name, v_taken_on, v_next_gt_on, v_answered, v_flagged, v_created_at, v_request_key);
        v_gt_map := v_gt_map || jsonb_build_object(v_old_id::text, v_new_id::text);
        c_gt_logs := c_gt_logs + 1;
      end if;
    end if;
  end loop;

  -- 3. entries
  for rec in select value from jsonb_array_elements(v_entries) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid entry record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_gt_id := (rec->>'gt_id')::uuid;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_not_listed_subject := nullif(rec->>'not_listed_subject', '');
    v_question_no := nullif(rec->>'question_no', '');
    v_key_disputed := coalesce((rec->>'key_disputed')::boolean, false);
    v_created_at := coalesce(nullif(rec->>'created_at', '')::timestamptz, now());
    v_request_key := nullif(rec->>'request_key', '')::uuid;

    if (v_concept_id is null) = (v_not_listed_subject is null)
       or (v_question_no is not null and length(v_question_no) > 12) then
      raise exception 'invalid entry record' using errcode = '22023';
    end if;

    -- Resolve gt_id through map (or existing student gt_log in merge mode)
    v_mapped_gt_id := nullif(v_gt_map->>(v_gt_id::text), '')::uuid;
    if v_mapped_gt_id is null and exists (
      select 1 from traps.gt_logs where id = v_gt_id and student_id = v_student
    ) then
      v_mapped_gt_id := v_gt_id;
    end if;

    if v_mapped_gt_id is null then
      s_entries := s_entries + 1;
      continue;
    end if;

    if v_concept_id is not null and not exists (
      select 1 from traps.concepts where concept_id = v_concept_id
    ) then
      s_entries := s_entries + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_entries := c_entries + 1;
    else
      select e.student_id into v_owner from traps.entries e where e.id = v_old_id;
      if v_owner = v_student then
        continue;
      end if;
      v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
      if v_request_key is not null and exists (
        select 1 from traps.entries where student_id = v_student and request_key = v_request_key
      ) then
        v_request_key := null;
      end if;
      insert into traps.entries (id, gt_id, student_id, concept_id, not_listed_subject, question_no, key_disputed, created_at, request_key)
      values (v_new_id, v_mapped_gt_id, v_student, v_concept_id, v_not_listed_subject, v_question_no, v_key_disputed, v_created_at, v_request_key);
      c_entries := c_entries + 1;
    end if;
  end loop;

  -- 4. studentConcepts
  for rec in select value from jsonb_array_elements(v_student_concepts) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid student concept record' using errcode = '22023';
    end if;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_first_logged_at := coalesce(nullif(rec->>'first_logged_at', '')::timestamptz, now());
    v_times_logged := coalesce((rec->>'times_logged')::int, 1);
    v_cleared_at := nullif(rec->>'cleared_at', '')::timestamptz;

    if v_concept_id is null or v_times_logged < 1 then
      raise exception 'invalid student concept record' using errcode = '22023';
    end if;

    if not exists (select 1 from traps.concepts where concept_id = v_concept_id) then
      s_student_concepts := s_student_concepts + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_student_concepts := c_student_concepts + 1;
    else
      insert into traps.student_concepts (student_id, concept_id, first_logged_at, times_logged, cleared_at)
      values (v_student, v_concept_id, v_first_logged_at, v_times_logged, v_cleared_at)
      on conflict (student_id, concept_id) do update set
        first_logged_at = least(traps.student_concepts.first_logged_at, excluded.first_logged_at),
        times_logged = greatest(traps.student_concepts.times_logged, excluded.times_logged),
        cleared_at = case
          when traps.student_concepts.cleared_at is null then excluded.cleared_at
          when excluded.cleared_at is null then traps.student_concepts.cleared_at
          else greatest(traps.student_concepts.cleared_at, excluded.cleared_at)
        end;
      c_student_concepts := c_student_concepts + 1;
    end if;
  end loop;

  -- 5. attempts
  for rec in select value from jsonb_array_elements(v_attempts) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid attempt record' using errcode = '22023';
    end if;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_item_id := (rec->>'item_id')::uuid;
    v_chosen := (rec->>'chosen')::int;
    v_correct := (rec->>'correct')::boolean;
    v_confidence := nullif(rec->>'confidence', '');
    v_attempt_mode := nullif(rec->>'mode', '');
    v_created_at := coalesce(nullif(rec->>'created_at', '')::timestamptz, now());
    v_request_key := nullif(rec->>'request_key', '')::uuid;
    v_miss_reason := nullif(rec->>'miss_reason', '');
    v_version_id := nullif(rec->>'version_id', '')::uuid;
    v_choice_indices := case
      when rec ? 'choice_indices' and jsonb_typeof(rec->'choice_indices') = 'array' then
        array(select x::int from jsonb_array_elements_text(rec->'choice_indices') as x)
      else null
    end;
    v_result_due_on := nullif(rec->>'result_due_on', '')::date;
    v_result_cleared := case when rec ? 'result_cleared' and rec->'result_cleared' <> 'null'::jsonb then (rec->>'result_cleared')::boolean else null end;
    v_elapsed_ms := case when rec ? 'elapsed_ms' and rec->'elapsed_ms' <> 'null'::jsonb then (rec->>'elapsed_ms')::int else null end;

    if v_concept_id is null or v_item_id is null
       or v_chosen is null or v_chosen < 0 or v_chosen > 11
       or v_correct is null
       or (v_confidence is not null and v_confidence not in ('sure', 'unsure', 'guess'))
       or v_attempt_mode is null or v_attempt_mode not in ('practice', 'retest', 'hunt', 'daily', 'diagnostic', 'recheck', 'cram')
       or (v_miss_reason is not null and v_miss_reason not in ('didnt_know', 'mixed_up', 'misread', 'trap'))
       or (v_elapsed_ms is not null and (v_elapsed_ms < 0 or v_elapsed_ms > 600000)) then
      raise exception 'invalid attempt record' using errcode = '22023';
    end if;

    -- Skip safely if item, concept, or version is retired/unknown
    if not exists (select 1 from traps.concepts where concept_id = v_concept_id) then
      s_attempts := s_attempts + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_attempts := s_attempts + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if v_version_id is not null and not exists (
      select 1 from gate.versions where item_id = v_item_id and id = v_version_id
    ) then
      s_attempts := s_attempts + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_attempts := c_attempts + 1;
    else
      -- Idempotent merge: skip if identical attempt already exists for this student
      if p_mode = 'merge' and (
        (v_request_key is not null and exists (
          select 1 from traps.attempts where student_id = v_student and request_key = v_request_key
        ))
        or exists (
          select 1 from traps.attempts
          where student_id = v_student
            and item_id = v_item_id
            and created_at = v_created_at
            and chosen = v_chosen
            and mode = v_attempt_mode
        )
      ) then
        continue;
      end if;

      insert into traps.attempts (
        student_id, concept_id, item_id, chosen, correct, confidence, mode,
        created_at, request_key, miss_reason, version_id, choice_indices,
        result_due_on, result_cleared, elapsed_ms
      )
      values (
        v_student, v_concept_id, v_item_id, v_chosen, v_correct, v_confidence, v_attempt_mode,
        v_created_at, v_request_key, v_miss_reason, v_version_id, v_choice_indices,
        v_result_due_on, v_result_cleared, v_elapsed_ms
      );
      c_attempts := c_attempts + 1;
    end if;
  end loop;

  -- 6. schedule (traps.item_schedule)
  for rec in select value from jsonb_array_elements(v_schedule) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid schedule record' using errcode = '22023';
    end if;
    v_item_id := (rec->>'item_id')::uuid;
    v_concept_id := nullif(rec->>'concept_id', '');
    v_interval_days := (rec->>'interval_days')::int;
    v_due_on := (rec->>'due_on')::date;
    v_reps := coalesce((rec->>'reps')::int, 0);
    v_lapses := coalesce((rec->>'lapses')::int, 0);
    v_last_at := (rec->>'last_at')::timestamptz;

    if v_item_id is null or v_concept_id is null
       or v_interval_days is null or v_interval_days < 1 or v_interval_days > 180
       or v_due_on is null or v_last_at is null or v_reps < 0 or v_lapses < 0 then
      raise exception 'invalid schedule record' using errcode = '22023';
    end if;

    if not exists (select 1 from traps.concepts where concept_id = v_concept_id) then
      s_schedule := s_schedule + 1;
      if not (v_concept_id = any(v_retired_concepts)) and cardinality(v_retired_concepts) < 50 then
        v_retired_concepts := array_append(v_retired_concepts, v_concept_id);
      end if;
      continue;
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_schedule := s_schedule + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_schedule := c_schedule + 1;
    else
      insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
      values (v_student, v_item_id, v_concept_id, v_interval_days, v_due_on, v_reps, v_lapses, v_last_at)
      on conflict (student_id, item_id) do update set
        concept_id = excluded.concept_id,
        interval_days = excluded.interval_days,
        due_on = excluded.due_on,
        reps = excluded.reps,
        lapses = excluded.lapses,
        last_at = excluded.last_at
      where excluded.last_at > traps.item_schedule.last_at;
      c_schedule := c_schedule + 1;
    end if;
  end loop;

  -- 7. diagnostics
  for rec in select value from jsonb_array_elements(v_diagnostics) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid diagnostic record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_diag_kind := nullif(rec->>'kind', '');
    v_diag_started_at := coalesce(nullif(rec->>'started_at', '')::timestamptz, now());
    v_diag_finished_at := nullif(rec->>'finished_at', '')::timestamptz;

    if v_diag_kind is null or v_diag_kind not in ('baseline', 'recheck')
       or jsonb_typeof(rec->'item_ids') <> 'array' then
      raise exception 'invalid diagnostic record' using errcode = '22023';
    end if;

    v_raw_item_ids := array(select x::uuid from jsonb_array_elements_text(rec->'item_ids') as x);
    v_raw_version_ids := case
      when rec ? 'version_ids' and jsonb_typeof(rec->'version_ids') = 'array' then
        array(select x::uuid from jsonb_array_elements_text(rec->'version_ids') as x)
      else null
    end;

    if cardinality(v_raw_item_ids) < 1 or cardinality(v_raw_item_ids) > 40
       or (v_raw_version_ids is not null and cardinality(v_raw_version_ids) <> cardinality(v_raw_item_ids)) then
      raise exception 'invalid diagnostic record' using errcode = '22023';
    end if;

    -- Filter out retired items while preserving paired version_ids positions
    v_filtered_item_ids := '{}';
    v_filtered_version_ids := case when v_raw_version_ids is not null then '{}' else null end;
    for v_idx in 1..cardinality(v_raw_item_ids) loop
      if exists (select 1 from gate.items where id = v_raw_item_ids[v_idx]) then
        v_filtered_item_ids := array_append(v_filtered_item_ids, v_raw_item_ids[v_idx]);
        if v_raw_version_ids is not null then
          v_filtered_version_ids := array_append(v_filtered_version_ids, v_raw_version_ids[v_idx]);
        end if;
      else
        if not (v_raw_item_ids[v_idx]::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
          v_retired_items := array_append(v_retired_items, v_raw_item_ids[v_idx]::text);
        end if;
      end if;
    end loop;

    if cardinality(v_filtered_item_ids) < 1 then
      s_diagnostics := s_diagnostics + 1;
      continue;
    end if;

    if p_dry_run then
      c_diagnostics := c_diagnostics + 1;
    else
      -- In merge mode, keep existing diagnostic for that kind if already present
      if p_mode = 'merge' and exists (
        select 1 from traps.diagnostics where student_id = v_student and kind = v_diag_kind
      ) then
        continue;
      end if;
      select d.student_id into v_owner from traps.diagnostics d where d.id = v_old_id;
      v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
      insert into traps.diagnostics (id, student_id, kind, item_ids, started_at, finished_at, version_ids)
      values (v_new_id, v_student, v_diag_kind, v_filtered_item_ids, v_diag_started_at, v_diag_finished_at, v_filtered_version_ids)
      on conflict (student_id, kind) do nothing;
      c_diagnostics := c_diagnostics + 1;
    end if;
  end loop;

  -- 8. questionNotes
  for rec in select value from jsonb_array_elements(v_question_notes) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid question note record' using errcode = '22023';
    end if;
    v_item_id := coalesce(nullif(rec->>'itemId', ''), nullif(rec->>'item_id', ''))::uuid;
    v_note := coalesce(rec->>'note', '');
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, nullif(rec->>'updated_at', '')::timestamptz, v_created_at);

    if v_item_id is null or char_length(btrim(v_note)) < 1 or char_length(btrim(v_note)) > 1000 then
      raise exception 'invalid question note record' using errcode = '22023';
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_question_notes := s_question_notes + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_question_notes := c_question_notes + 1;
    else
      insert into traps.question_notes (student_id, item_id, note, created_at, updated_at)
      values (v_student, v_item_id, v_note, v_created_at, v_updated_at)
      on conflict (student_id, item_id) do update set
        note = excluded.note,
        updated_at = excluded.updated_at
      where excluded.updated_at > traps.question_notes.updated_at;
      c_question_notes := c_question_notes + 1;
    end if;
  end loop;

  -- 9. questionHighlights
  for rec in select value from jsonb_array_elements(v_question_highlights) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid question highlight record' using errcode = '22023';
    end if;
    v_item_id := coalesce(nullif(rec->>'itemId', ''), nullif(rec->>'item_id', ''))::uuid;
    v_version_id := coalesce(nullif(rec->>'versionId', ''), nullif(rec->>'version_id', ''))::uuid;
    v_stem_ranges := coalesce(rec->'stem', rec->'stem_ranges', '[]'::jsonb);
    v_rationale_ranges := coalesce(rec->'rationales', rec->'rationale_ranges', '{}'::jsonb);
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, nullif(rec->>'updated_at', '')::timestamptz, v_created_at);

    if v_item_id is null or v_version_id is null
       or jsonb_typeof(v_stem_ranges) <> 'array'
       or jsonb_typeof(v_rationale_ranges) <> 'object' then
      raise exception 'invalid question highlight record' using errcode = '22023';
    end if;

    if not exists (select 1 from gate.versions where item_id = v_item_id and id = v_version_id) then
      s_question_highlights := s_question_highlights + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if p_dry_run then
      c_question_highlights := c_question_highlights + 1;
    else
      insert into traps.question_highlights (student_id, item_id, version_id, stem_ranges, rationale_ranges, created_at, updated_at)
      values (v_student, v_item_id, v_version_id, v_stem_ranges, v_rationale_ranges, v_created_at, v_updated_at)
      on conflict (student_id, item_id, version_id) do update set
        stem_ranges = excluded.stem_ranges,
        rationale_ranges = excluded.rationale_ranges,
        updated_at = excluded.updated_at
      where excluded.updated_at > traps.question_highlights.updated_at;
      c_question_highlights := c_question_highlights + 1;
    end if;
  end loop;

  -- 10. bookmarkTags
  for rec in select value from jsonb_array_elements(v_bookmark_tags) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid bookmark tag record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_tag_label := btrim(coalesce(rec->>'label', ''));
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, nullif(rec->>'updated_at', '')::timestamptz, v_created_at);

    if v_old_id is null or char_length(v_tag_label) < 1 or char_length(v_tag_label) > 32 then
      raise exception 'invalid bookmark tag record' using errcode = '22023';
    end if;

    if p_dry_run then
      v_tag_map := v_tag_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      c_bookmark_tags := c_bookmark_tags + 1;
    else
      -- Reuse existing tag for this student if same label (case-insensitive)
      select bt.id into v_existing_tag_id
      from traps.bookmark_tags bt
      where bt.student_id = v_student and lower(btrim(bt.label)) = lower(v_tag_label);

      if v_existing_tag_id is not null then
        v_tag_map := v_tag_map || jsonb_build_object(v_old_id::text, v_existing_tag_id::text);
      else
        select bt.student_id into v_owner from traps.bookmark_tags bt where bt.id = v_old_id;
        v_new_id := case when v_owner is null then v_old_id else gen_random_uuid() end;
        insert into traps.bookmark_tags (id, student_id, label, created_at, updated_at)
        values (v_new_id, v_student, v_tag_label, v_created_at, v_updated_at);
        v_tag_map := v_tag_map || jsonb_build_object(v_old_id::text, v_new_id::text);
        c_bookmark_tags := c_bookmark_tags + 1;
      end if;
    end if;
  end loop;

  -- 11. savedItemTags (ensures traps.saved_items parent row exists)
  for rec in select value from jsonb_array_elements(v_saved_item_tags) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid saved item tag record' using errcode = '22023';
    end if;
    v_item_id := coalesce(nullif(rec->>'itemId', ''), nullif(rec->>'item_id', ''))::uuid;
    v_tag_key := coalesce(nullif(rec->>'tagKey', ''), nullif(rec->>'tag_key', ''));
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, nullif(rec->>'created_at', '')::timestamptz, now());

    if v_item_id is null or v_tag_key is null then
      raise exception 'invalid saved item tag record' using errcode = '22023';
    end if;

    if not exists (select 1 from gate.items where id = v_item_id) then
      s_saved_item_tags := s_saved_item_tags + 1;
      if not (v_item_id::text = any(v_retired_items)) and cardinality(v_retired_items) < 50 then
        v_retired_items := array_append(v_retired_items, v_item_id::text);
      end if;
      continue;
    end if;

    if v_tag_key = any(array[
      'preset:high_yield',
      'preset:revisit_before_exam',
      'preset:confusing',
      'preset:image_or_table'
    ]) then
      v_mapped_tag_id := null;
    else
      -- Custom tag UUID key: resolve through bookmark_tags map or existing student tags
      v_mapped_tag_id := nullif(v_tag_map->>v_tag_key, '')::uuid;
      if v_mapped_tag_id is null then
        if v_tag_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           and exists (select 1 from traps.bookmark_tags where id = v_tag_key::uuid and student_id = v_student) then
          v_mapped_tag_id := v_tag_key::uuid;
        else
          s_saved_item_tags := s_saved_item_tags + 1;
          continue;
        end if;
      end if;
      v_tag_key := v_mapped_tag_id::text;
    end if;

    if p_dry_run then
      c_saved_item_tags := c_saved_item_tags + 1;
    else
      insert into traps.saved_items (student_id, item_id)
      values (v_student, v_item_id)
      on conflict (student_id, item_id) do nothing;

      insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id, created_at)
      values (v_student, v_item_id, v_tag_key, v_mapped_tag_id, v_created_at)
      on conflict (student_id, item_id, tag_key) do nothing;
      c_saved_item_tags := c_saved_item_tags + 1;
    end if;
  end loop;

  -- 12. flashcardDecks (a deck with the same name is reused, never duplicated)
  for rec in select value from jsonb_array_elements(v_flashcard_decks) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid flashcard deck record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_deck_name := regexp_replace(traps._sanitize_flashcard_text(rec->>'name'), E'\\s+', ' ', 'g');
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, v_created_at);

    if v_old_id is null or char_length(v_deck_name) < 1 or char_length(v_deck_name) > 80 then
      raise exception 'invalid flashcard deck record' using errcode = '22023';
    end if;

    if p_dry_run then
      v_deck_map := v_deck_map || jsonb_build_object(v_old_id::text, v_old_id::text);
      c_flashcard_decks := c_flashcard_decks + 1;
    else
      select fd.id into v_deck_id
      from traps.flashcard_decks fd
      where fd.student_id = v_student and lower(btrim(fd.name)) = lower(v_deck_name);

      if v_deck_id is null then
        v_new_id := case
          when exists (select 1 from traps.flashcard_decks fd where fd.id = v_old_id) then gen_random_uuid()
          else v_old_id
        end;
        insert into traps.flashcard_decks (id, student_id, name, created_at, updated_at)
        values (v_new_id, v_student, v_deck_name, v_created_at, v_updated_at);
        v_deck_id := v_new_id;
        c_flashcard_decks := c_flashcard_decks + 1;
      end if;
      v_deck_map := v_deck_map || jsonb_build_object(v_old_id::text, v_deck_id::text);
    end if;
  end loop;

  -- 13. flashcards (a card already in the deck with the same text is left as it is)
  for rec in select value from jsonb_array_elements(v_flashcards) loop
    if jsonb_typeof(rec) <> 'object' then
      raise exception 'invalid flashcard record' using errcode = '22023';
    end if;
    v_old_id := (rec->>'id')::uuid;
    v_deck_id := nullif(v_deck_map->>coalesce(rec->>'deckId', ''), '')::uuid;
    v_card_type := rec->>'cardType';
    v_front := traps._sanitize_flashcard_text(rec->>'front');
    v_back := traps._sanitize_flashcard_text(rec->>'back');
    v_item_id := nullif(rec->>'sourceItemId', '')::uuid;
    v_interval_days := coalesce((rec->>'intervalDays')::int, 0);
    v_due_on := coalesce(nullif(rec->>'dueOn', '')::date, traps.today());
    v_reps := coalesce((rec->>'reps')::int, 0);
    v_lapses := coalesce((rec->>'lapses')::int, 0);
    v_last_reviewed_at := nullif(rec->>'lastReviewedAt', '')::timestamptz;
    v_created_at := coalesce(nullif(rec->>'createdAt', '')::timestamptz, now());
    v_updated_at := coalesce(nullif(rec->>'updatedAt', '')::timestamptz, v_created_at);

    if v_old_id is null or v_deck_id is null
       or v_card_type is null or v_card_type not in ('basic', 'cloze')
       or char_length(v_front) < 1 or char_length(v_front) > 2000
       or char_length(v_back) > 2000
       or (v_card_type = 'basic' and char_length(v_back) < 1)
       or (v_card_type = 'cloze' and v_front !~ '\{\{c[1-9][0-9]*::[^}]+?\}\}')
       or v_interval_days < 0 or v_interval_days > 180
       or v_reps < 0 or v_lapses < 0 then
      raise exception 'invalid flashcard record' using errcode = '22023';
    end if;

    if p_dry_run then
      c_flashcards := c_flashcards + 1;
      continue;
    end if;

    if exists (
      select 1 from traps.flashcards fc
      where fc.student_id = v_student and fc.deck_id = v_deck_id
        and fc.card_type = v_card_type and fc.front = v_front and fc.back = v_back
    ) then
      continue;
    end if;

    insert into traps.flashcards (
      id, student_id, deck_id, card_type, front, back,
      source_item_id, source_subject, source_title,
      interval_days, due_on, reps, lapses, last_reviewed_at, created_at, updated_at
    ) values (
      case
        when exists (select 1 from traps.flashcards fc where fc.id = v_old_id) then gen_random_uuid()
        else v_old_id
      end,
      v_student, v_deck_id, v_card_type, v_front, v_back,
      case when exists (select 1 from gate.items gi where gi.id = v_item_id) then v_item_id else null end,
      nullif(left(traps._sanitize_flashcard_text(rec->>'sourceSubject'), 80), ''),
      nullif(left(traps._sanitize_flashcard_text(rec->>'sourceTitle'), 160), ''),
      v_interval_days, v_due_on, v_reps, v_lapses, v_last_reviewed_at, v_created_at, v_updated_at
    );
    c_flashcards := c_flashcards + 1;
  end loop;

  return jsonb_build_object(
    'dryRun', p_dry_run,
    'mode', p_mode,
    'schemaVersion', v_schema_version,
    'counts', jsonb_build_object(
      'gtLogs', c_gt_logs,
      'entries', c_entries,
      'studentConcepts', c_student_concepts,
      'attempts', c_attempts,
      'schedule', c_schedule,
      'diagnostics', c_diagnostics,
      'questionNotes', c_question_notes,
      'questionHighlights', c_question_highlights,
      'bookmarkTags', c_bookmark_tags,
      'savedItemTags', c_saved_item_tags,
      'flashcardDecks', c_flashcard_decks,
      'flashcards', c_flashcards,
      'prefs', v_prefs_count
    ),
    'skipped', jsonb_build_object(
      'total', s_entries + s_student_concepts + s_attempts + s_schedule + s_diagnostics + s_question_notes + s_question_highlights + s_saved_item_tags,
      'entries', s_entries,
      'studentConcepts', s_student_concepts,
      'attempts', s_attempts,
      'schedule', s_schedule,
      'diagnostics', s_diagnostics,
      'questionNotes', s_question_notes,
      'questionHighlights', s_question_highlights,
      'savedItemTags', s_saved_item_tags,
      'retiredItems', to_jsonb(v_retired_items),
      'retiredConcepts', to_jsonb(v_retired_concepts)
    )
  );
end;
$$;

-- A cram answer never clears a trap, so it must not count towards clearing either.
create or replace function traps.held_back(p_student uuid, p_concept text) returns boolean
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select coalesce((
 select a.correct and a.confidence = 'sure' and a.created_at > clock_timestamp() - interval '7 days'
 from traps.attempts a
 where a.student_id = p_student and a.concept_id = p_concept and a.mode not in ('hunt', 'cram')
 order by a.created_at desc, a.id desc
 limit 1
), false)
$$;

create or replace function traps.concept_clearance(p_concept text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_sc traps.student_concepts;
 v_title text;
 v_subject text;
 v_episode_start timestamptz;
 v_sure jsonb;
 v_earliest timestamptz;
 v_next_eligible date;
 v_attempts jsonb;
 v_miss_reasons jsonb;
 v_answered_today boolean;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_concept is null or btrim(p_concept) = '' then raise exception 'concept required' using errcode='22023'; end if;
 v_student := gate.actor();

 select c.title, c.subject into v_title, v_subject from traps.concepts c where c.concept_id = p_concept;
 if not found then return null; end if;

 select * into v_sc from traps.student_concepts sc where sc.student_id = v_student and sc.concept_id = p_concept;
 select max(e.created_at) into v_episode_start
 from traps.entries e where e.student_id = v_student and e.concept_id = p_concept;

 -- Distinct items answered Sure-and-right outside Hunt since episode start (earliest timestamp per item).
 select
  coalesce(jsonb_agg(jsonb_build_object('itemId', s.item_id, 'at', s.first_at) order by s.first_at), '[]'::jsonb),
  min(s.first_at)
 into v_sure, v_earliest
 from (
  select a.item_id, min(a.created_at) as first_at
  from traps.attempts a
  where a.student_id = v_student
    and a.concept_id = p_concept
    and a.mode not in ('hunt', 'cram')
    and a.correct
    and a.confidence = 'sure'
    and a.created_at >= coalesce(v_episode_start, '-infinity'::timestamptz)
  group by a.item_id
 ) s;

 if v_sc.cleared_at is null and v_earliest is not null then
  v_next_eligible := ((v_earliest + interval '7 days') at time zone 'Asia/Kolkata')::date;
 else
  v_next_eligible := null;
 end if;

 select coalesce(jsonb_agg(jsonb_build_object(
  'itemId', a.item_id,
  'answeredAt', a.created_at,
  'confidence', a.confidence,
  'correct', a.correct,
  'mode', a.mode,
  'missReason', a.miss_reason
 ) order by a.created_at desc, a.id desc), '[]'::jsonb)
 into v_attempts
 from (
  select * from traps.attempts
  where student_id = v_student and concept_id = p_concept
    and created_at >= coalesce(v_episode_start, '-infinity'::timestamptz)
  order by created_at desc, id desc
  limit 30
 ) a;

 select coalesce(jsonb_object_agg(r.miss_reason, r.n), '{}'::jsonb)
 into v_miss_reasons
 from (
  select a.miss_reason, count(*)::int as n
  from traps.attempts a
  where a.student_id = v_student and a.concept_id = p_concept
    and a.miss_reason is not null
    and a.created_at >= coalesce(v_episode_start, '-infinity'::timestamptz)
  group by a.miss_reason
 ) r;

 select exists(
  select 1 from traps.attempts a
  where a.student_id = v_student and a.concept_id = p_concept
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()
 ) into v_answered_today;

 return jsonb_build_object(
  'conceptId', p_concept,
  'title', v_title,
  'subject', v_subject,
  'episodeStart', v_episode_start,
  'sureCorrect', v_sure,
  'clearedAt', v_sc.cleared_at,
  'nextEligibleOn', v_next_eligible,
  'attempts', v_attempts,
  'missReasons', v_miss_reasons,
  'answeredToday', v_answered_today
 );
end;
$$;

create or replace function traps.next_card() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_today date;
 v_concept text;
 v_card jsonb;
 v_note uuid;
 v_question jsonb;
 v_mode text;
 v_aged_sure boolean;
 v_ask boolean;
 v_remaining int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();

 select count(*)::int into v_remaining
 from traps.student_concepts sc
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed)
  and exists (
   select 1 from traps.published_items() q
   where q.kind = 'question' and q.concept_id = sc.concept_id
     and not exists (select 1 from traps.item_deferrals def
      where def.student_id = v_student and def.item_id = q.item_id
        and (def.suspended_at is not null or def.buried_until > v_today))
  );

 select sc.concept_id
 into v_concept
 from traps.student_concepts sc
 join traps.concepts c on c.concept_id = sc.concept_id
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed)
  and exists (
   select 1 from traps.published_items() q
   where q.kind = 'question' and q.concept_id = sc.concept_id
     and not exists (select 1 from traps.item_deferrals def
      where def.student_id = v_student and def.item_id = q.item_id
        and (def.suspended_at is not null or def.buried_until > v_today))
  )
 order by (select max(a.created_at) from traps.attempts a
   where a.student_id = v_student and a.concept_id = sc.concept_id) asc nulls first,
  sc.first_logged_at,
  sc.concept_id
 limit 1;
 if not found then return null; end if;

 select n.body, n.item_id into v_card, v_note
 from traps.published_items() n
 where n.kind = 'note' and n.concept_id = v_concept
 order by n.item_id
 limit 1;

 v_aged_sure := exists (
  select 1 from traps.attempts a
  where a.student_id = v_student and a.concept_id = v_concept and a.mode not in ('hunt', 'cram')
   and a.correct and a.confidence = 'sure'
   and a.created_at <= clock_timestamp() - interval '7 days');
 v_ask := true;

 with questions as (
  select q.item_id, q.body, md5(v_student::text || q.item_id::text) as h
  from traps.published_items() q
  where q.kind = 'question' and q.concept_id = v_concept
    and not exists (select 1 from traps.item_deferrals def
     where def.student_id = v_student and def.item_id = q.item_id
       and (def.suspended_at is not null or def.buried_until > v_today))
 ),
 ranked as (
  select qs.item_id, qs.body, qs.h, row_number() over (order by qs.h) as rn, count(*) over () as total
  from questions qs
 ),
 scored as (
  select r.item_id, r.body, r.h,
   (r.total >= 5 and r.rn <= 2) as is_retest,
   (select max(a.created_at) from traps.attempts a
     where a.student_id = v_student and a.item_id = r.item_id) as last_at
  from ranked r
 ),
 choice as (
  select s.item_id, s.body, s.h, s.last_at,
   case
    when not s.is_retest and s.last_at is null then 1
    when s.is_retest and s.last_at is null and v_aged_sure then 2
    when not s.is_retest then 3
   end as step
  from scored s
 )
 select traps.question_view(c.item_id,v_concept,c.body),case when c.step=2 then 'retest' else 'practice' end
 into v_question,v_mode
 from choice c
 where c.step is not null
 order by c.step, c.last_at asc nulls first, c.h
 limit 1;

 if v_question is null then return null; end if;
 return v_question || jsonb_build_object(
  'card',jsonb_build_object('core',v_card->>'core','trap',v_card->>'trap','itemId',v_note,
   'reviewBasis',(select s.basis from gate.status s where s.id=v_note)),
  'mode',v_mode,'askConfidence',v_ask,'queueRemaining',v_remaining);
end
$$;

create or replace function traps.overview() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_concepts jsonb;
  v_gts jsonb;
  v_prefs jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  with studyable as (
    select distinct s.concept_id
    from traps.studyable_concepts() as s(concept_id)
  ),
  sure_counts as (
    select a.concept_id, count(*)::int as n
    from traps.attempts a
    where a.student_id = v_student
      and a.mode not in ('hunt', 'cram')
      and a.correct
      and a.confidence = 'sure'
    group by a.concept_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'conceptId', c.concept_id,
    'title', c.title,
    'subject', c.subject,
    'timesLogged', sc.times_logged,
    'firstLoggedAt', sc.first_logged_at,
    'clearedAt', sc.cleared_at,
    'studyable', st.concept_id is not null,
    'sureCorrect', coalesce(ac.n, 0)
  ) order by (sc.cleared_at is not null), sc.first_logged_at desc), '[]'::jsonb)
  into v_concepts
  from traps.student_concepts sc
  join traps.concepts c on c.concept_id = sc.concept_id
  left join studyable st on st.concept_id = c.concept_id
  left join sure_counts ac on ac.concept_id = sc.concept_id
  where sc.student_id = v_student;

  with recent_gts as materialized (
    select g.id, g.name, g.taken_on, g.created_at, g.answered, g.flagged
    from traps.gt_logs g
    where g.student_id = v_student
    order by g.taken_on desc, g.created_at desc
    limit 50
  ),
  entry_counts as (
    select e.gt_id, count(*)::int as n_traps
    from recent_gts rg
    join traps.entries e on e.gt_id = rg.id
    group by e.gt_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'gtId', g.id,
    'name', g.name,
    'takenOn', g.taken_on,
    'traps', coalesce(ec.n_traps, 0),
    'rate', traps.rate(coalesce(ec.n_traps, 0), g.answered, g.flagged)
  ) order by g.taken_on desc, g.created_at desc), '[]'::jsonb)
  into v_gts
  from recent_gts g
  left join entry_counts ec on ec.gt_id = g.id;

  select coalesce(
    (
      select jsonb_build_object('exam', p.exam, 'showMarks', p.show_marks, 'reminder', p.reminder)
      from traps.prefs p
      where p.student_id = v_student
    ),
    jsonb_build_object('exam', 'neetpg', 'showMarks', false, 'reminder', null)
  )
  into v_prefs;

  return jsonb_build_object('concepts', v_concepts, 'gts', v_gts, 'prefs', v_prefs);
end;
$$;

create or replace function traps.anki_export_items(
  p_sources text[] default array['traps', 'confident_miss', 'wrong', 'saved', 'noted'],
  p_subjects text[] default null,
  p_saved_tags text[] default null,
  p_limit int default 2000
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_sources text[];
  v_limit int;
  v_include_traps boolean;
  v_include_qbank boolean;
  v_items jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_limit := least(greatest(coalesce(p_limit, 2000), 1), 2000);

  if p_sources is null then
    v_sources := array['traps', 'confident_miss', 'wrong', 'saved', 'noted'];
  elsif cardinality(p_sources) = 0 then
    return '[]'::jsonb;
  else
    if exists (
      select 1 from unnest(p_sources) u(src)
      where u.src is null
         or u.src not in ('traps', 'confident_miss', 'wrong', 'saved', 'noted')
    ) then
      raise exception 'invalid export source' using errcode = '22023';
    end if;
    v_sources := p_sources;
  end if;

  perform traps.bank_check_saved_tags(p_saved_tags);

  v_include_traps := 'traps' = any(v_sources);
  v_include_qbank :=
    'confident_miss' = any(v_sources)
    or 'wrong' = any(v_sources)
    or 'saved' = any(v_sources)
    or 'noted' = any(v_sources);

  with concept_cards as (
    select
      0 as sort_group,
      case when sc.cleared_at is not null then 1 else 0 end as sort_rank,
      sc.first_logged_at as sort_ts,
      c.concept_id as sort_id,
      jsonb_build_object(
        'kind', 'concept',
        'conceptId', c.concept_id,
        'title', c.title,
        'subject', c.subject,
        'timesLogged', sc.times_logged,
        'sureCorrect', (
          select count(*)::int from traps.attempts a
          where a.student_id = sc.student_id
            and a.concept_id = sc.concept_id
            and a.mode not in ('hunt', 'cram')
            and a.correct
            and a.confidence = 'sure'
        ),
        'clearedAt', sc.cleared_at,
        'rationale', (
          select coalesce(
            nullif(btrim(np.body->>'trap'), ''),
            nullif(btrim(np.body->>'core'), '')
          )
          from traps.published np
          where np.concept_id = c.concept_id and np.kind = 'note'
          order by np.item_id
          limit 1
        ),
        'sources', jsonb_build_array('traps'),
        'bookmarkTags', '[]'::jsonb
      ) as card
    from traps.student_concepts sc
    join traps.concepts c on c.concept_id = sc.concept_id
    where v_include_traps
      and sc.student_id = v_student
      and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
  ),
  matched_qbank as (
    select
      f.item_id,
      f.concept_id,
      f.subject,
      f.is_confident_miss,
      f.is_wrong,
      f.is_saved,
      f.is_noted
    from traps.bank_pool_flags(v_student, p_subjects, null, 'any') f
    join traps.anki_exportable_items(v_student) x on x.item_id = f.item_id
    where v_include_qbank
      and not f.held
      and (
        ('confident_miss' = any(v_sources) and f.is_confident_miss)
        or ('wrong' = any(v_sources) and f.is_wrong)
        or ('saved' = any(v_sources) and f.is_saved and (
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
        ))
        or ('noted' = any(v_sources) and f.is_noted)
      )
  ),
  question_cards as (
    select
      1 as sort_group,
      case
        when mq.is_confident_miss then 0
        when mq.is_wrong then 1
        when mq.is_noted then 2
        else 3
      end as sort_rank,
      coalesce(qn.updated_at, sv.saved_at, to_timestamp(0)) as sort_ts,
      mq.item_id::text as sort_id,
      jsonb_build_object(
        'kind', 'question',
        'itemId', mq.item_id::text,
        'conceptId', mq.concept_id,
        'title', coalesce(nullif(btrim(c.title), ''), nullif(btrim(p.body->>'title'), ''), mq.concept_id),
        'subject', mq.subject,
        'stem', p.body->>'stem',
        'correctAnswer', ans.correct_answer,
        'explanation', ans.explanation,
        'personalNote', qn.note,
        'intervalDays', sched.interval_days,
        'dueOn', sched.due_on,
        'reps', sched.reps,
        'lapses', sched.lapses,
        'lastAt', sched.last_at,
        'sources', to_jsonb(array_remove(array[
          case when mq.is_confident_miss then 'confident_miss' end,
          case when mq.is_wrong then 'wrong' end,
          case when mq.is_saved then 'saved' end,
          case when mq.is_noted then 'noted' end
        ], null)),
        'bookmarkTags', coalesce(tags.labels, '[]'::jsonb)
      ) as card
    from matched_qbank mq
    join traps.published p on p.item_id = mq.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = mq.concept_id
    left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = mq.item_id
    left join traps.question_notes qn on qn.student_id = v_student and qn.item_id = mq.item_id
    left join traps.item_schedule sched on sched.student_id = v_student and sched.item_id = mq.item_id
    left join lateral (
      select
        string_agg(nullif(btrim(o.opt->>'text'), ''), '; ' order by o.ord) as correct_answer,
        string_agg(nullif(btrim(o.opt->>'rationale'), ''), ' ' order by o.ord) as explanation
      from jsonb_array_elements(coalesce(p.body->'options', '[]'::jsonb)) with ordinality as o(opt, ord)
      where (o.ord - 1)::int = any(traps.question_answer_indices(p.body))
    ) ans on true
    left join lateral (
      select jsonb_agg(
        case sit.tag_key
          when 'preset:high_yield' then 'High-yield'
          when 'preset:revisit_before_exam' then 'Revisit before exam'
          when 'preset:confusing' then 'Confusing'
          when 'preset:image_or_table' then 'Image or table'
          else coalesce(bt.label, sit.tag_key)
        end
        order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc
      ) as labels
      from traps.saved_item_tags sit
      left join traps.bookmark_tags bt on bt.id = sit.custom_tag_id and bt.student_id = v_student
      where sit.student_id = v_student and sit.item_id = mq.item_id
    ) tags on true
  ),
  combined as (
    select sort_group, sort_rank, sort_ts, sort_id, card from concept_cards
    union all
    select sort_group, sort_rank, sort_ts, sort_id, card from question_cards
  ),
  limited as (
    select card, sort_group, sort_rank, sort_ts, sort_id
    from combined
    order by sort_group asc, sort_rank asc, sort_ts desc, sort_id asc
    limit v_limit
  )
  select coalesce(
    jsonb_agg(l.card order by l.sort_group asc, l.sort_rank asc, l.sort_ts desc, l.sort_id asc),
    '[]'::jsonb
  )
  into v_items
  from limited l;

  return v_items;
end;
$$;

revoke all on function
  traps.bank_pool_flags(uuid, text[], text, text, text[], int),
  traps.bank_pool(uuid, text[], text, text[], text, text[], text[], int),
  traps.study_profile_with_plan(uuid, int, int, int, int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

revoke all on function
  traps.bank_pool_source_counts(text[], text, text, text[], text[], int),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], text[], int),
  traps.create_custom_run(text[], text[], text, int, text, text[], int, int, text[], boolean, int),
  traps.update_custom_run(uuid, text, uuid, int, int, text, int),
  traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text[], boolean, text, text)
  from public, authenticated, anon;
grant execute on function
  traps.bank_pool_source_counts(text[], text, text, text[], text[], int),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], text[], int),
  traps.create_custom_run(text[], text[], text, int, text, text[], int, int, text[], boolean, int),
  traps.update_custom_run(uuid, text, uuid, int, int, text, int),
  traps.set_prefs(text, boolean, text, text, boolean, text, int, int, int, int, text, boolean, text, text, text[], boolean, text, text)
  to recall_web, recall_student;

commit;
