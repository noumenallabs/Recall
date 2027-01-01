-- Store precomputed stem_tsv on traps.published and defer preview formatting
-- and concept metadata retrieval until after LIMIT in traps.search_bank_questions.
begin;

alter table traps.published
  add column if not exists stem_tsv tsvector
  generated always as (
    case when kind = 'question'
      then to_tsvector('english', coalesce(body->>'stem', ''))
    end
  ) stored;

create index if not exists published_question_stem_tsv_idx
  on traps.published
  using gin (stem_tsv)
  where kind = 'question';

drop index if exists traps.published_question_stem_fts_idx;

create or replace function traps.search_bank_questions(
  p_query text,
  p_limit int default 8
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_query text;
  v_limit int;
  v_tsq tsquery;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  v_query := btrim(coalesce(p_query, ''));
  if char_length(v_query) < 2 then
    return '[]'::jsonb;
  end if;
  if char_length(v_query) > 120 then
    raise exception 'invalid query' using errcode = '22023';
  end if;

  v_limit := least(greatest(coalesce(p_limit, 8), 1), 20);

  begin
    v_tsq := websearch_to_tsquery('english', v_query);
  exception when others then
    v_tsq := null;
  end;

  if v_tsq is null or v_tsq::text = '' then
    v_tsq := plainto_tsquery('english', v_query);
  end if;

  if v_tsq is null or v_tsq::text = '' then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'itemId', m.item_id,
        'conceptId', m.concept_id,
        'title', coalesce(c.title, m.body->>'title'),
        'subject', c.subject,
        'stemPreview', left(btrim(regexp_replace(coalesce(m.body->>'stem', ''), '\s+', ' ', 'g')), 160)
      )
      order by m.rank desc, m.item_id asc
    )
    from (
      select
        p.item_id,
        p.concept_id,
        p.body,
        ts_rank_cd(p.stem_tsv, v_tsq) as rank
      from traps.published p
      where p.kind = 'question'
        and p.stem_tsv @@ v_tsq
        and exists (
          select 1 from traps.concepts c
          where c.concept_id = p.concept_id
        )
        and not exists (
          select 1 from traps.diagnostics dg
          where dg.student_id = v_student
            and dg.finished_at is null
            and p.item_id = any(dg.item_ids)
        )
      order by rank desc, p.item_id asc
      limit v_limit
    ) m
    join traps.concepts c on c.concept_id = m.concept_id
  ), '[]'::jsonb);
end;
$$;

revoke all on function traps.search_bank_questions(text, int)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

grant execute on function traps.search_bank_questions(text, int)
  to recall_web, recall_student;

commit;
