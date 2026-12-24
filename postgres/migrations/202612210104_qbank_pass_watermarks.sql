-- Non-destructive QBank and subject pass watermarks.
--
-- Students can reset the full QBank or specific subjects for a fresh revision pass
-- without deleting historical rows from traps.attempts or wiping saved bookmarks,
-- logged Grand Tests, mistake entries, diagnostics, question reports, or preferences.
--
-- * traps.qbank_resets: per-student whole-bank (subject = '') and per-subject reset timestamps.
-- * traps.bank_pool_flags / traps.my_latest / traps.bank_source_counts: filter attempts by
--   each question's effective reset timestamp greatest(all_reset, subject_reset).
-- * traps.reset_qbank_progress(p_subjects, p_keep_schedules): records watermarks and optionally
--   clears spaced-repetition schedules (traps.item_schedule) for the reset scope.
-- * traps.delete_my_data(): also clears traps.qbank_resets during a full account wipe.
begin;

create table if not exists traps.qbank_resets (
  student_id uuid not null references gate.members,
  subject text not null,
  reset_at timestamptz not null default clock_timestamp(),
  primary key (student_id, subject)
);

revoke all on traps.qbank_resets
  from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- Keep traps.bank_pool_flags inlinable (plain SQL, stable, no SECURITY DEFINER, no SET clause).
create or replace function traps.bank_pool_flags(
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
    select distinct on (a.item_id) a.item_id, a.correct, a.confidence, a.created_at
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
  ),
  all_reset as (
    select r.reset_at
    from traps.qbank_resets r
    where r.student_id = p_student and r.subject = ''
  )
  select p.item_id, p.version_id, p.concept_id,
    h.item_id is not null,
    (l.item_id is null or (greatest(ar.reset_at, sr.reset_at) is not null and l.created_at < greatest(ar.reset_at, sr.reset_at))),
    (l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and not l.correct),
    (l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and l.correct and l.confidence = 'guess'),
    bl.item_id is not null,
    s.due_on is not null and s.due_on <= traps.today() + 7,
    sv.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join all_reset ar on true
  left join traps.qbank_resets sr on sr.student_id = p_student and sr.subject = c.subject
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

-- This student's latest answer per question in the current pass (respecting reset watermarks).
-- Used by traps.bank_subjects(), traps.bank_concepts(), and traps.bank_set().
create or replace function traps.my_latest() returns table(item_id uuid, correct boolean)
language sql stable security definer set search_path = pg_catalog, gate, traps as $$
  select distinct on (a.item_id) a.item_id, a.correct
  from traps.attempts a
  join traps.concepts c on c.concept_id = a.concept_id
  left join traps.qbank_resets ar on ar.student_id = a.student_id and ar.subject = ''
  left join traps.qbank_resets sr on sr.student_id = a.student_id and sr.subject = c.subject
  where a.student_id = gate.actor()
    and (greatest(ar.reset_at, sr.reset_at) is null or a.created_at >= greatest(ar.reset_at, sr.reset_at))
  order by a.item_id, a.created_at desc, a.id desc
$$;

-- Keep legacy fallback traps.bank_source_counts aligned with reset watermarks.
create or replace function traps.bank_source_counts(p_subjects text[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare v_student uuid; v_today date;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  v_student := gate.actor();
  v_today := traps.today();
  return (
    with pool as (
      select p.item_id, p.version_id, c.subject
      from traps.published p
      join traps.concepts c on c.concept_id = p.concept_id
      where p.kind = 'question'
        and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
        and not exists (
          select 1 from traps.diagnostics dg
          where dg.student_id = v_student and dg.finished_at is null and p.item_id = any(dg.item_ids)
        )
    ),
    all_reset as (
      select r.reset_at
      from traps.qbank_resets r
      where r.student_id = v_student and r.subject = ''
    ),
    latest as (
      select distinct on (a.item_id) a.item_id, a.correct, a.confidence, a.created_at
      from traps.attempts a
      where a.student_id = v_student
      order by a.item_id, a.created_at desc, a.id desc
    ),
    blind as (
      select item_id from traps.blind_spot_items(v_student)
    )
    select jsonb_build_object(
      'unseen', count(*) filter (where l.item_id is null or (greatest(ar.reset_at, sr.reset_at) is not null and l.created_at < greatest(ar.reset_at, sr.reset_at)))::int,
      'wrong', count(*) filter (where l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and not l.correct)::int,
      'guessed_right', count(*) filter (where l.item_id is not null and (greatest(ar.reset_at, sr.reset_at) is null or l.created_at >= greatest(ar.reset_at, sr.reset_at)) and l.correct and l.confidence = 'guess')::int,
      'confident_miss', count(*) filter (where b.item_id is not null)::int,
      'due_week', count(*) filter (where s.due_on is not null and s.due_on <= v_today + 7)::int,
      'saved', count(*) filter (where sv.item_id is not null)::int,
      'all', count(*)::int
    )
    from pool p
    left join all_reset ar on true
    left join traps.qbank_resets sr on sr.student_id = v_student and sr.subject = p.subject
    left join latest l on l.item_id = p.item_id
    left join blind b on b.item_id = p.item_id
    left join traps.item_schedule s on s.student_id = v_student and s.item_id = p.item_id
    left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = p.item_id
  );
end;
$$;

-- Non-destructive QBank / subject pass reset.
create or replace function traps.reset_qbank_progress(
  p_subjects text[] default null,
  p_keep_schedules boolean default true
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_now timestamptz;
  v_keep boolean := coalesce(p_keep_schedules, true);
  v_subjects text[];
  v_schedules_cleared int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  perform traps.lock_student(v_student);
  v_now := clock_timestamp();

  if p_subjects is null or cardinality(p_subjects) = 0 then
    insert into traps.qbank_resets (student_id, subject, reset_at)
    values (v_student, '', v_now)
    on conflict (student_id, subject) do update set reset_at = excluded.reset_at;

    delete from traps.qbank_resets
    where student_id = v_student and subject <> '' and reset_at <= v_now;

    if not v_keep then
      delete from traps.item_schedule where student_id = v_student;
      get diagnostics v_schedules_cleared = row_count;
    end if;

    return jsonb_build_object(
      'scope', 'all',
      'subjects', '[]'::jsonb,
      'resetAt', v_now,
      'keptSchedules', v_keep,
      'schedulesCleared', v_schedules_cleared
    );
  end if;

  if exists (
    select 1 from unnest(p_subjects) u(s)
    where u.s is null or btrim(u.s) = '' or char_length(btrim(u.s)) > 80
  ) then
    raise exception 'invalid subject' using errcode = '22023';
  end if;

  select array_agg(distinct btrim(u.s) order by btrim(u.s))
  into v_subjects
  from unnest(p_subjects) u(s);

  insert into traps.qbank_resets (student_id, subject, reset_at)
  select v_student, u.s, v_now
  from unnest(v_subjects) u(s)
  on conflict (student_id, subject) do update set reset_at = excluded.reset_at;

  if not v_keep then
    delete from traps.item_schedule s
    using traps.concepts c
    where s.student_id = v_student
      and c.concept_id = s.concept_id
      and c.subject = any(v_subjects);
    get diagnostics v_schedules_cleared = row_count;
  end if;

  return jsonb_build_object(
    'scope', 'subjects',
    'subjects', to_jsonb(v_subjects),
    'resetAt', v_now,
    'keptSchedules', v_keep,
    'schedulesCleared', v_schedules_cleared
  );
end;
$$;

revoke all on function traps.reset_qbank_progress(text[], boolean) from public, authenticated, anon;
grant execute on function traps.reset_qbank_progress(text[], boolean) to recall_web;

-- Extend main's traps.delete_my_data() (from 202612200210_offline_and_recovery.sql)
-- to also clear reset watermark rows during a full account wipe.
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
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

commit;
