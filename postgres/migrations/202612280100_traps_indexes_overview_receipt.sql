-- Add btree indexes on traps.gt_logs and traps.entries and rewrite traps.overview()
-- and traps.receipt(uuid) to eliminate correlated subquery scan amplification.
begin;

create index if not exists gt_logs_student_taken_idx
  on traps.gt_logs (student_id, taken_on desc, created_at desc);

create index if not exists entries_gt_idx
  on traps.entries (gt_id);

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
      and a.mode <> 'hunt'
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

create or replace function traps.receipt(p_gt uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  g traps.gt_logs;
  v_traps int;
  v_not_listed int;
  v_disputed int;
  v_ready int;
  v_later int;
  v_waiting int;
  v_cleared int;
  v_disputed_only int;
  v_by_subject jsonb;
  v_repeats jsonb;
  v_prev_id uuid;
  v_prev_answered int;
  v_prev_flagged int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  select * into g from traps.gt_logs where id = p_gt and student_id = gate.actor();
  if not found then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  with gt_entries as materialized (
    select
      e.concept_id,
      e.not_listed_subject,
      e.key_disputed,
      c.subject as concept_subject,
      c.title as concept_title
    from traps.entries e
    left join traps.concepts c on c.concept_id = e.concept_id
    where e.gt_id = g.id
  ),
  totals as (
    select
      count(*)::int as traps,
      count(*) filter (where not_listed_subject is not null)::int as not_listed,
      count(*) filter (where key_disputed)::int as disputed
    from gt_entries
  ),
  by_subject as (
    select coalesce(
      jsonb_agg(jsonb_build_object('subject', s.subject, 'count', s.n) order by s.n desc, s.subject),
      '[]'::jsonb
    ) as val
    from (
      select coalesce(concept_subject, not_listed_subject) as subject, count(*)::int as n
      from gt_entries
      group by 1
    ) s
  ),
  gt_concepts as (
    select
      ge.concept_id,
      min(ge.concept_title) as title,
      bool_or(not ge.key_disputed) as has_undisputed,
      bool_and(ge.key_disputed) as all_disputed
    from gt_entries ge
    where ge.concept_id is not null
    group by ge.concept_id
  ),
  studyable as (
    select distinct s.concept_id
    from traps.studyable_concepts() as s(concept_id)
  ),
  concept_status as (
    select
      gc.concept_id,
      gc.title,
      gc.has_undisputed,
      gc.all_disputed,
      sc.times_logged,
      sc.cleared_at,
      st.concept_id is not null as studyable,
      case
        when gc.has_undisputed and sc.times_logged is not null and sc.cleared_at is null and st.concept_id is not null
        then traps.held_back(g.student_id, gc.concept_id)
        else false
      end as held
    from gt_concepts gc
    left join traps.student_concepts sc on sc.student_id = g.student_id and sc.concept_id = gc.concept_id
    left join studyable st on st.concept_id = gc.concept_id
  ),
  repeats as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object('conceptId', cs.concept_id, 'title', cs.title, 'timesLogged', cs.times_logged)
        order by cs.times_logged desc, cs.title
      ),
      '[]'::jsonb
    ) as val
    from concept_status cs
    where cs.times_logged >= 2
  ),
  status_counts as (
    select
      count(*) filter (where has_undisputed and times_logged is not null and cleared_at is null and studyable and not held)::int as ready,
      count(*) filter (where has_undisputed and times_logged is not null and cleared_at is null and studyable and held)::int as later,
      count(*) filter (where has_undisputed and times_logged is not null and cleared_at is null and not studyable)::int as waiting,
      count(*) filter (where has_undisputed and times_logged is not null and cleared_at is not null)::int as cleared,
      count(*) filter (where all_disputed)::int as disputed_only
    from concept_status
  )
  select
    t.traps, t.not_listed, t.disputed,
    bs.val, rp.val,
    sc.ready, sc.later, sc.waiting, sc.cleared, sc.disputed_only
  into
    v_traps, v_not_listed, v_disputed,
    v_by_subject, v_repeats,
    v_ready, v_later, v_waiting, v_cleared, v_disputed_only
  from totals t, by_subject bs, repeats rp, status_counts sc;

  select p.id, p.answered, p.flagged
  into v_prev_id, v_prev_answered, v_prev_flagged
  from traps.gt_logs p
  where p.student_id = g.student_id and (p.taken_on, p.created_at) < (g.taken_on, g.created_at)
  order by p.taken_on desc, p.created_at desc
  limit 1;

  return jsonb_build_object(
    'gtId', g.id,
    'name', g.name,
    'platform', g.platform,
    'takenOn', g.taken_on,
    'traps', v_traps,
    'notListed', v_not_listed,
    'disputed', v_disputed,
    'bySubject', v_by_subject,
    'repeats', v_repeats,
    'rate', traps.rate(v_traps, g.answered, g.flagged),
    'previousRate', case
      when v_prev_id is null then null
      else traps.rate((select count(*)::int from traps.entries e where e.gt_id = v_prev_id), v_prev_answered, v_prev_flagged)
    end,
    'readyNow', v_ready,
    'later', v_later,
    'waiting', v_waiting,
    'cleared', v_cleared,
    'disputedOnly', v_disputed_only,
    -- Kept for older clients: now this test's ready concepts, not an account-wide count.
    'tomorrow', v_ready
  );
end;
$$;

revoke execute on function traps.overview(), traps.receipt(uuid)
  from public, authenticated, anon;

grant execute on function traps.overview(), traps.receipt(uuid)
  to recall_web;

commit;
