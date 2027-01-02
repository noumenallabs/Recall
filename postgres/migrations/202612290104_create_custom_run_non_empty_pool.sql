-- Enforce non-empty matching pools in traps.create_custom_run before inserting
-- into traps.custom_runs, raising SQLSTATE 55000 ('no matching questions') when
-- zero questions match the requested scope.
begin;

create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all'],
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

  if p_saved_tags is not null and cardinality(p_saved_tags) > 0 then
    perform traps.bank_check_saved_tags(p_saved_tags);
    select array_agg(distinct k order by k) into v_saved_tags from unnest(p_saved_tags) k;
  else
    v_saved_tags := null;
  end if;

  if not exists (
    select 1
    from traps.bank_pool(v_student, v_subjects, null, v_sources, p_difficulty, v_saved_tags)
    limit 1
  ) then
    raise exception 'no matching questions' using errcode = '55000';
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

commit;
