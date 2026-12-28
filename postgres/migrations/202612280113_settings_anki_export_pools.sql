-- Expand Settings Anki export with selectable QBank revision pools.
-- 1. Extends traps.settings_counts() with per-pool export counts and active bookmark tags.
-- 2. Adds traps.anki_export_items() returning unified concept trap and QBank question cards
--    scoped to the authenticated student via gate.actor().
-- 3. Question cards carry the correct answer, so only questions whose answer the student has
--    already seen are counted or exported (traps.anki_exportable_items).
begin;

-- Questions whose answer this student has been shown: answered before, or part of a submitted mock.
-- A question in a mock that is still open (running or paused) stays out until the mock is submitted.
create or replace function traps.anki_exportable_items(p_student uuid) returns table(item_id uuid)
language sql stable set search_path = pg_catalog, gate, traps as $$
  (
    select a.item_id from traps.attempts a where a.student_id = p_student
    union
    select u.item_id
    from traps.mock_sessions ms, unnest(ms.item_ids) u(item_id)
    where ms.student_id = p_student and ms.submitted_at is not null
  )
  except
  select u.item_id
  from traps.mock_sessions ms, unnest(ms.item_ids) u(item_id)
  where ms.student_id = p_student and ms.submitted_at is null and ms.abandoned_at is null
$$;

revoke all on function traps.anki_exportable_items(uuid)
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

create or replace function traps.settings_counts() returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_concept_count int := 0;
  v_paused_count int := 0;
  v_confident_miss int := 0;
  v_wrong int := 0;
  v_saved int := 0;
  v_noted int := 0;
  v_qbank_unique int := 0;
  v_untagged_saved int := 0;
  v_bookmark_tags jsonb := '[]'::jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  select count(*)::int into v_concept_count
  from traps.student_concepts sc
  join traps.concepts c on c.concept_id = sc.concept_id
  where sc.student_id = v_student;

  select count(*)::int into v_paused_count
  from traps.item_deferrals d
  join traps.published p on p.item_id = d.item_id and p.kind = 'question'
  where d.student_id = v_student and d.suspended_at is not null;

  select
    count(*) filter (where f.is_confident_miss)::int,
    count(*) filter (where f.is_wrong)::int,
    count(*) filter (where f.is_saved)::int,
    count(*) filter (where f.is_noted)::int,
    count(*) filter (
      where f.is_confident_miss or f.is_wrong or f.is_saved or f.is_noted
    )::int
  into v_confident_miss, v_wrong, v_saved, v_noted, v_qbank_unique
  from traps.bank_pool_flags(v_student, null, null, 'any') f
  join traps.anki_exportable_items(v_student) x on x.item_id = f.item_id
  where not f.held;

  if v_saved > 0 then
    with holds as (
      select distinct u.item_id
      from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
      where dg.student_id = v_student and dg.finished_at is null
    ),
    saved_items as materialized (
      select s.item_id
      from traps.saved_items s
      join traps.published p on p.item_id = s.item_id and p.kind = 'question'
      join traps.concepts c on c.concept_id = p.concept_id
      join traps.anki_exportable_items(v_student) x on x.item_id = s.item_id
      left join holds h on h.item_id = s.item_id
      where s.student_id = v_student and h.item_id is null
    ),
    tag_counts as (
      select sit.tag_key, count(*)::int as cnt
      from traps.saved_item_tags sit
      join saved_items si on si.item_id = sit.item_id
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
      select 0 as grp, pr.ord as ord, null::timestamptz as created_at,
        pr.tag_key as key, pr.label, tc.cnt as count
      from presets pr
      join tag_counts tc on tc.tag_key = pr.tag_key
      union all
      select 1 as grp, 0 as ord, bt.created_at,
        bt.id::text as key, bt.label, tc.cnt as count
      from traps.bookmark_tags bt
      join tag_counts tc on tc.tag_key = bt.id::text
      where bt.student_id = v_student
    )
    select
      coalesce((
        select jsonb_agg(
          jsonb_build_object('key', t.key, 'label', t.label, 'count', t.count)
          order by t.grp asc, t.ord asc, t.created_at asc, t.key asc
        )
        from all_tags t
      ), '[]'::jsonb),
      (
        select count(*)::int
        from saved_items si
        where not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = si.item_id
        )
      )
    into v_bookmark_tags, v_untagged_saved;
  end if;

  return jsonb_build_object(
    'conceptCount', v_concept_count,
    'pausedCount', v_paused_count,
    'ankiPools', jsonb_build_object(
      'traps', v_concept_count,
      'confident_miss', v_confident_miss,
      'wrong', v_wrong,
      'saved', v_saved,
      'noted', v_noted,
      'totalUnique', v_concept_count + v_qbank_unique
    ),
    'bookmarkTags', v_bookmark_tags,
    'untaggedSavedCount', v_untagged_saved
  );
end;
$$;

revoke all on function traps.settings_counts()
  from public, authenticated, anon, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function traps.settings_counts()
  to recall_web;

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
            and a.mode <> 'hunt'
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

revoke all on function traps.anki_export_items(text[], text[], text[], int)
  from public, authenticated, anon, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function traps.anki_export_items(text[], text[], text[], int)
  to recall_web;

commit;
