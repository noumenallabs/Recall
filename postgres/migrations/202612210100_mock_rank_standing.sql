begin;

-- Calibrated rank estimator with rolling 90-day live cohort percentile.
-- 1. Versioned, read-only score-to-percentile & rank-band calibration table.
-- 2. Partial index on traps.mock_sessions for fast 90-day cohort aggregation.
-- 3. traps.mock_standing(...) helper using window & ordered-set aggregates.
-- 4. Updated traps.submit_mock(uuid) and traps.recent_mocks(int).

create table traps.mock_rank_calibration (
 profile_id text not null check (profile_id in ('neet-pg', 'ini-cet')),
 sitting_year int not null check (sitting_year >= 2020),
 calibration_label text not null,
 pct_floor numeric(5,2) not null check (pct_floor >= 0 and pct_floor <= 100),
 percentile numeric(5,2) not null check (percentile >= 0 and percentile <= 100),
 rank_low int not null check (rank_low >= 1),
 rank_high int not null check (rank_high > rank_low),
 primary key (profile_id, sitting_year, pct_floor)
);

revoke all on traps.mock_rank_calibration
 from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- NEET-PG 2025 score curve (~228,000 candidates; normalized percentage of max score).
insert into traps.mock_rank_calibration (profile_id, sitting_year, calibration_label, pct_floor, percentile, rank_low, rank_high) values
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',   0.00,  0.50, 215000, 228000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  15.00,  5.00, 205000, 222000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  25.00, 14.00, 185000, 205000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  35.00, 28.00, 152000, 174000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  45.00, 45.00, 114000, 134000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  52.00, 58.00,  86000, 104000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  58.00, 68.50,  64000,  78000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  64.00, 77.50,  44000,  56000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  68.00, 83.00,  31000,  41000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  72.00, 87.80,  18500,  24500),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  76.00, 89.40,  16500,  21000),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  80.00, 93.80,   9500,  13500),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  84.00, 96.80,   4500,   7200),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  88.00, 98.60,   1800,   3200),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  92.00, 99.50,    450,   1100),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve',  96.00, 99.85,     80,    300),
 ('neet-pg', 2025, 'Estimated from NEET-PG 2025 score curve', 100.00, 99.95,      1,     50);

-- INI-CET 2025 score curve (~80,000 candidates; normalized percentage of max score).
insert into traps.mock_rank_calibration (profile_id, sitting_year, calibration_label, pct_floor, percentile, rank_low, rank_high) values
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',   0.00,  0.50,  74000,  80000),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  20.00,  8.00,  69000,  76000),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  32.00, 22.00,  58000,  66000),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  42.00, 40.00,  44000,  52000),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  50.00, 56.00,  31000,  39000),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  56.00, 68.00,  22000,  28500),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  62.00, 79.00,  13500,  18500),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  67.00, 86.50,   8200,  12000),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  72.00, 92.00,   4500,   7200),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  77.00, 95.80,   2100,   3800),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  82.00, 98.10,    850,   1700),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  87.00, 99.30,    250,    650),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve',  92.00, 99.80,     40,    180),
 ('ini-cet', 2025, 'Estimated from INI-CET 2025 score curve', 100.00, 99.95,      1,     35);

-- Partial index supporting rolling 90-day cohort aggregates per exam profile.
create index if not exists mock_sessions_cohort_idx
 on traps.mock_sessions (profile_id, submitted_at desc)
 where submitted_at is not null;

-- Compute calibrated percentile/rank band and (when N >= 50 in 90d) live cohort stats.
create or replace function traps.mock_standing(
 p_profile_id text,
 p_score numeric,
 p_max_score numeric,
 p_total_items int,
 p_session_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_min_items int;
 v_norm_pct numeric;
 v_sitting_year int;
 v_low record;
 v_high record;
 v_ratio numeric;
 v_cal_pct numeric;
 v_rank_low int;
 v_rank_high int;
 v_cal_label text;
 v_cohort_size int := 0;
 v_cohort_pct numeric := null;
 v_cohort_median numeric := null;
 v_cohort_top10 numeric := null;
begin
 if p_profile_id = 'ini-cet' then
  v_min_items := 100; -- 50% of 200-item target
 else
  v_min_items := 90;  -- 50% of 180-item target
 end if;

 v_norm_pct := round(
  greatest(0::numeric, least(100::numeric,
   case when coalesce(p_max_score, 0) > 0 then (coalesce(p_score, 0) / p_max_score) * 100 else 0 end
  )),
  1
 );

 -- Partial-length mocks omit national rank-band estimates and live cohort stats.
 if coalesce(p_total_items, 0) < v_min_items then
  return jsonb_build_object(
   'isFullLength', false,
   'normalizedPct', v_norm_pct,
   'calibratedPercentile', null,
   'estimatedRankLow', null,
   'estimatedRankHigh', null,
   'calibrationLabel', null,
   'cohortSize', null,
   'cohortPercentile', null,
   'cohortMedianScore', null,
   'cohortTop10Score', null
  );
 end if;

 select max(sitting_year) into v_sitting_year
 from traps.mock_rank_calibration
 where profile_id = p_profile_id;

 if v_sitting_year is not null then
  select * into v_low
  from traps.mock_rank_calibration
  where profile_id = p_profile_id and sitting_year = v_sitting_year and pct_floor <= v_norm_pct
  order by pct_floor desc
  limit 1;

  select * into v_high
  from traps.mock_rank_calibration
  where profile_id = p_profile_id and sitting_year = v_sitting_year and pct_floor >= v_norm_pct
  order by pct_floor asc
  limit 1;

  if v_low is null then v_low := v_high; end if;
  if v_high is null then v_high := v_low; end if;

  if v_low is not null then
   v_cal_label := v_low.calibration_label;
   if v_high.pct_floor = v_low.pct_floor then
    v_ratio := 0;
   else
    v_ratio := (v_norm_pct - v_low.pct_floor) / (v_high.pct_floor - v_low.pct_floor);
   end if;
   v_cal_pct := round(greatest(0.1::numeric, least(99.9::numeric,
    v_low.percentile + (v_high.percentile - v_low.percentile) * v_ratio
   )), 1);
   v_rank_low := greatest(1, round(v_low.rank_low + (v_high.rank_low - v_low.rank_low) * v_ratio)::int);
   v_rank_high := greatest(v_rank_low + 1, round(v_low.rank_high + (v_high.rank_high - v_low.rank_high) * v_ratio)::int);
  end if;
 end if;

 -- Rolling 90-day live cohort aggregates (no PII; only unlocked when N >= 50).
 with cohort_entries as (
  select ms.id as sid, (ms.result->>'score')::numeric as score
  from traps.mock_sessions ms
  where ms.profile_id = p_profile_id
    and ms.submitted_at is not null
    and ms.submitted_at >= clock_timestamp() - interval '90 days'
    and cardinality(ms.item_ids) >= v_min_items
    and ms.result is not null
    and (ms.result->>'score') is not null
    and (p_session_id is null or ms.id <> p_session_id)
  union all
  select coalesce(p_session_id, '00000000-0000-0000-0000-000000000000'::uuid) as sid,
         coalesce(p_score, 0)::numeric as score
 ),
 cohort_ranked as (
  select sid, score, percent_rank() over (order by score) as p_rank
  from cohort_entries
 ),
 cohort_agg as (
  select
   count(*)::int as n,
   round((percentile_cont(0.5) within group (order by score))::numeric, 1) as median_score,
   round((percentile_cont(0.9) within group (order by score))::numeric, 1) as top10_score
  from cohort_entries
 )
 select
  a.n,
  case when a.n >= 50 then round(greatest(0.1::numeric, least(99.9::numeric, (r.p_rank * 100)::numeric)), 1) else null end,
  case when a.n >= 50 then a.median_score else null end,
  case when a.n >= 50 then a.top10_score else null end
 into v_cohort_size, v_cohort_pct, v_cohort_median, v_cohort_top10
 from cohort_agg a
 join cohort_ranked r on r.sid = coalesce(p_session_id, '00000000-0000-0000-0000-000000000000'::uuid)
 limit 1;

 return jsonb_build_object(
  'isFullLength', true,
  'normalizedPct', v_norm_pct,
  'calibratedPercentile', v_cal_pct,
  'estimatedRankLow', v_rank_low,
  'estimatedRankHigh', v_rank_high,
  'calibrationLabel', v_cal_label,
  'cohortSize', case when v_cohort_size >= 50 then v_cohort_size else null end,
  'cohortPercentile', v_cohort_pct,
  'cohortMedianScore', v_cohort_median,
  'cohortTop10Score', v_cohort_top10
 );
end;
$$;

revoke all on function traps.mock_standing(text, numeric, numeric, int, uuid)
 from public, authenticated, anon;

-- Extend traps.submit_mock (preserving all behavior from 202612190205_mock_section_timers.sql)
-- to compute and store standing inside traps.mock_sessions.result.
create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
 v_break_even numeric;
 v_result jsonb;
 v_now timestamptz := clock_timestamp();
 v_locked_sections jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0;
 end if;

 with graded as (
  select
   (u.ord - 1)::int as item_index,
   u.item_id,
   u.version_id,
   v.body->>'conceptId' as concept_id,
   coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
   coalesce(c.subject, 'General') as subject,
   coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
   ma.confidence,
   traps.question_answer_indices(v.body) as key_indices,
   cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0 as is_answered,
   (cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0
     and coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body)) as is_correct
  from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
  join gate.versions v on v.id = u.version_id
  left join traps.concepts c on c.concept_id = v.body->>'conceptId'
  left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
 ),
 totals as (
  select
   count(*)::int as total_items,
   count(*) filter (where is_answered)::int as answered,
   count(*) filter (where is_correct)::int as correct,
   count(*) filter (where is_answered and not is_correct)::int as wrong,
   count(*) filter (where not is_answered)::int as skipped
  from graded
 ),
 conf_rows as (
  select
   coalesce(confidence, 'unmarked') as conf,
   count(*) filter (where is_correct)::int as r_cnt,
   count(*) filter (where is_answered and not is_correct)::int as w_cnt
  from graded
  where is_answered
  group by coalesce(confidence, 'unmarked')
 ),
 past_misses as (
  select ms.id as sid, (elem->>'conceptId') as concept_id, (elem->>'title') as title, (elem->>'subject') as subject
  from traps.mock_sessions ms,
   lateral jsonb_array_elements(coalesce(ms.result->'missedConcepts', '[]'::jsonb)) elem
  where ms.student_id = v_student and ms.submitted_at is not null and ms.id <> v_session.id
  union all
  select distinct v_session.id, g.concept_id, g.title, g.subject
  from graded g where g.is_answered and not g.is_correct and g.concept_id is not null
 ),
 recurring as (
  select concept_id, max(title) as title, max(subject) as subject, count(distinct sid)::int as mocks_missed
  from past_misses
  group by concept_id
  having count(distinct sid) >= 2
  order by mocks_missed desc, max(title)
  limit 10
 )
 select jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'submittedAt', v_now,
  'totalItems', t.total_items,
  'answered', t.answered,
  'correct', t.correct,
  'wrong', t.wrong,
  'skipped', t.skipped,
  'score', round((t.correct * v_mark_right + t.wrong * v_mark_wrong)::numeric, 2),
  'maxScore', round((t.total_items * v_mark_right)::numeric, 2),
  'markCorrect', v_mark_right,
  'markWrong', round(v_mark_wrong::numeric, 2),
  'standing', traps.mock_standing(
   v_session.profile_id,
   round((t.correct * v_mark_right + t.wrong * v_mark_wrong)::numeric, 2),
   round((t.total_items * v_mark_right)::numeric, 2),
   t.total_items,
   v_session.id
  ),
  'byConfidence', jsonb_build_object(
   'sure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'sure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unsure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unsure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'guess', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'guess'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unmarked', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unmarked'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0))
  ),
  'confidentMisses', jsonb_build_object(
   'count', (select count(*)::int from graded where is_answered and not is_correct and confidence = 'sure'),
   'marksLost', round(((select count(*) from graded where is_answered and not is_correct and confidence = 'sure') * abs(v_mark_wrong))::numeric, 2),
   'items', coalesce((select jsonb_agg(jsonb_build_object('itemId', item_id, 'conceptId', concept_id, 'title', title, 'subject', subject) order by item_index)
     from graded where is_answered and not is_correct and confidence = 'sure'), '[]'::jsonb)
  ),
  'guessAccuracy', (
   select jsonb_build_object(
    'answered', count(*)::int,
    'correct', count(*) filter (where is_correct)::int,
    'rate', case when count(*) > 0 then round((count(*) filter (where is_correct)::numeric / count(*)::numeric) * 100, 1) else null end,
    'breakEvenRate', v_break_even
   )
   from graded where is_answered and confidence = 'guess'
  ),
  'recurringTopics', coalesce((select jsonb_agg(jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject, 'mocksMissed', mocks_missed)) from recurring), '[]'::jsonb),
  'missedConcepts', coalesce((select jsonb_agg(distinct jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject)) from graded where is_answered and not is_correct and concept_id is not null), '[]'::jsonb),
  'bySubject', coalesce((select jsonb_agg(jsonb_build_object(
   'subject', s.subject, 'total', s.total, 'correct', s.correct, 'wrong', s.wrong, 'skipped', s.skipped
  ) order by s.subject) from (
   select subject, count(*)::int as total, count(*) filter (where is_correct)::int as correct,
    count(*) filter (where is_answered and not is_correct)::int as wrong,
    count(*) filter (where not is_answered)::int as skipped
   from graded group by subject
  ) s), '[]'::jsonb)
 )
 into v_result
 from totals t;

 select coalesce(jsonb_agg(
  sec || jsonb_build_object(
   'locked', true,
   'lockedAt', coalesce(sec->'lockedAt', to_jsonb(v_now))
  ) order by ord
 ), '[]'::jsonb)
 into v_locked_sections
 from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) with ordinality as s(sec, ord);

 update traps.mock_sessions
 set submitted_at = v_now, result = v_result, sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

-- Extend traps.recent_mocks to include stored standing metadata.
create or replace function traps.recent_mocks(p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'sessionId', ms.id,
   'profileId', ms.profile_id,
   'startedAt', ms.started_at,
   'submittedAt', ms.submitted_at,
   'score', ms.result->'score',
   'maxScore', ms.result->'maxScore',
   'correct', ms.result->'correct',
   'wrong', ms.result->'wrong',
   'skipped', ms.result->'skipped',
   'totalItems', ms.result->'totalItems',
   'standing', ms.result->'standing'
  ) order by ms.submitted_at desc)
  from (
   select * from traps.mock_sessions
   where student_id = gate.actor() and submitted_at is not null
   order by submitted_at desc
   limit least(greatest(coalesce(p_limit, 10), 1), 20)
  ) ms
 ), '[]'::jsonb);
end;
$$;

revoke all on function
 traps.submit_mock(uuid),
 traps.recent_mocks(int)
from public, authenticated, anon;

grant execute on function
 traps.submit_mock(uuid),
 traps.recent_mocks(int)
to recall_web;

commit;
