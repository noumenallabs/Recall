-- Lossless Anki round-trip:
-- 1. Include traps.item_schedule SRS fields in traps.anki_export_items() question cards.
-- 2. Add optional note column on traps.entries for imported Anki card backs.
-- 3. Extend traps.add_entries_batch() to lift the per-GT cap to 500 only for platform = 'Anki',
--    persist optional backText notes, and seed traps.item_schedule from imported reviewMeta
--    (clamped to 1..180 days, never overwriting more recent Recall activity).
begin;

alter table traps.entries
  add column if not exists note text check (note is null or char_length(note) <= 1000);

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

revoke all on function traps.anki_export_items(text[], text[], text[], int)
  from public, authenticated, anon, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function traps.anki_export_items(text[], text[], text[], int)
  to recall_web;

create or replace function traps.add_entries_batch(p_gt uuid, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
 c_subjects constant text[] := array[
  'Anatomy','Physiology','Biochemistry','Pathology','Microbiology','Pharmacology','Forensic Medicine',
  'Community Medicine','ENT','Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology','Pediatrics',
  'Orthopaedics','Dermatology','Psychiatry','Anaesthesia','Radiology'];
 v_student uuid;
 v_platform text;
 v_gt_cap int;
 v_len int;
 v_gt_count int;
 v_elem jsonb;
 v_concept text;
 v_subject text;
 v_question_no text;
 v_key_disputed boolean;
 v_note text;
 v_review_meta jsonb;
 v_raw_interval int;
 v_raw_reps int;
 v_raw_lapses int;
 v_interval_days int;
 v_reps int;
 v_lapses int;
 v_due_on date;
 v_seed_last_at timestamptz;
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
 if p_gt is null then
  raise exception 'not permitted' using errcode='42501';
 end if;

 select g.platform into v_platform
 from traps.gt_logs g
 where g.id = p_gt and g.student_id = v_student;
 if not found then
  raise exception 'not permitted' using errcode='42501';
 end if;

 v_gt_cap := case when v_platform = 'Anki' then 500 else 60 end;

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

   if v_gt_count >= v_gt_cap then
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

   if v_elem->'backText' is null or jsonb_typeof(v_elem->'backText') = 'null' then
    v_note := null;
   elsif jsonb_typeof(v_elem->'backText') = 'string' then
    v_note := nullif(btrim(left(v_elem->>'backText', 1000)), '');
   else
    raise exception 'invalid entry' using errcode='22023';
   end if;

   if v_elem->'reviewMeta' is null or jsonb_typeof(v_elem->'reviewMeta') = 'null' then
    v_review_meta := null;
   elsif jsonb_typeof(v_elem->'reviewMeta') = 'object' then
    v_review_meta := v_elem->'reviewMeta';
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

   insert into traps.entries (gt_id, student_id, concept_id, not_listed_subject, question_no, key_disputed, request_key, note)
   values (p_gt, v_student, v_concept, v_subject, v_question_no, coalesce(v_key_disputed, false), v_key, v_note)
   returning id into v_id;

   if v_concept is not null then
    insert into traps.student_concepts (student_id, concept_id)
    values (v_student, v_concept)
    on conflict (student_id, concept_id) do update set
     times_logged = traps.student_concepts.times_logged + 1,
     cleared_at = null;

    if v_note is not null then
     insert into traps.question_notes (student_id, item_id, note, created_at, updated_at)
     select v_student, p.item_id, v_note, clock_timestamp(), clock_timestamp()
     from traps.published p
     where p.concept_id = v_concept and p.kind = 'question'
     on conflict (student_id, item_id) do nothing;
    end if;

    if v_review_meta is not null then
     v_raw_interval := case
      when jsonb_typeof(v_review_meta->'intervalDays') = 'number'
       then round((v_review_meta->>'intervalDays')::numeric)::int
      else null
     end;
     v_raw_reps := case
      when jsonb_typeof(v_review_meta->'reps') = 'number'
       then round((v_review_meta->>'reps')::numeric)::int
      else null
     end;
     v_raw_lapses := case
      when jsonb_typeof(v_review_meta->'lapses') = 'number'
       then round((v_review_meta->>'lapses')::numeric)::int
      else null
     end;

     if (v_raw_interval is not null and v_raw_interval > 0)
        or (v_raw_reps is not null and v_raw_reps > 0) then
      v_interval_days := least(180, greatest(1, coalesce(v_raw_interval, 1)));
      v_reps := least(10000, greatest(0, coalesce(v_raw_reps, 1)));
      v_lapses := least(10000, greatest(0, coalesce(v_raw_lapses, 0)));
      v_due_on := traps.today() + v_interval_days;
      v_seed_last_at := clock_timestamp() - interval '1 day';

      insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
      select v_student, p.item_id, v_concept, v_interval_days, v_due_on, v_reps, v_lapses, v_seed_last_at
      from traps.published p
      where p.concept_id = v_concept and p.kind = 'question'
      on conflict (student_id, item_id) do update set
       interval_days = excluded.interval_days,
       due_on = excluded.due_on,
       reps = excluded.reps,
       lapses = excluded.lapses,
       last_at = excluded.last_at
      where traps.item_schedule.last_at < excluded.last_at;
     end if;
    end if;
   end if;

   v_gt_count := v_gt_count + 1;
   v_results := v_results || jsonb_build_array(jsonb_build_object(
    'requestKey', v_key,
    'ok', true,
    'id', v_id
   ));
  exception
   when sqlstate '55000' or sqlstate '22023' then
    get stacked diagnostics v_err = message_text;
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
