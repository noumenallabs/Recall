-- Move traps.qbank_resets watermarks out of the attempt aggregation CTE onto the outer
-- published/concepts join and replace the three sorted array_agg expressions in
-- traps.bank_pool_flags with sort-free index-ordered operations over
-- attempts_student_item_flags_idx.
--
-- 1. latest computes each item's latest attempt via DISTINCT ON (a.item_id) ordered by
--    (a.item_id, a.created_at desc, a.id desc), matching attempts_student_item_flags_idx
--    with zero Sort nodes.
-- 2. attempt_max computes all-time max(created_at) for confident misses and correct
--    attempts grouped by a.item_id with no ORDER BY inside aggregates.
-- 3. Both CTEs are unique on item_id and bank_pool_flags remains plain LANGUAGE sql STABLE
--    (no SECURITY DEFINER, no SET clauses), preserving PostgreSQL join elimination when
--    callers pass sources=['all'] (and eliminating attempt_max when confident_miss is not
--    requested).
-- 4. Pass reset watermarks (traps.qbank_resets ar / sr) are joined on the outer query and
--    evaluated against latest.created_at; is_confident_miss stays all-time.
begin;

create or replace function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text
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
    s.due_on is not null and s.due_on <= traps.today() + 7,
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
    and (
      p_difficulty = 'any'
      or (coalesce(d.attempts, 0) >= 50 and (
        (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
        or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
        or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
      ))
    )
$$;

revoke all on function
  traps.bank_pool_flags(uuid, text[], text, text)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

commit;
