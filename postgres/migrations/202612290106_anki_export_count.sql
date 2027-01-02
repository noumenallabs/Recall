-- Lightweight count-only RPC for Settings Anki export filter previews.
-- Mirrors traps.anki_export_items() authorization, pool/subject/tag predicates,
-- and exportability checks without materializing card payloads,
-- correlated subqueries, LATERAL option/tag aggregations, sorting, or JSONB.
begin;

create or replace function traps.anki_export_count(
  p_sources text[] default array['traps', 'confident_miss', 'wrong', 'saved', 'noted'],
  p_subjects text[] default null,
  p_saved_tags text[] default null,
  p_limit int default 2000
) returns int
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_sources text[];
  v_limit int;
  v_include_traps boolean;
  v_include_qbank boolean;
  v_concept_count int := 0;
  v_qbank_count int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  -- May pass the 2,000-card export cap so Settings can say how many cards match in all.
  v_limit := least(greatest(coalesce(p_limit, 2000), 1), 100000);

  if p_sources is null then
    v_sources := array['traps', 'confident_miss', 'wrong', 'saved', 'noted'];
  elsif cardinality(p_sources) = 0 then
    return 0;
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

  if v_include_traps then
    select count(*)::int
    into v_concept_count
    from traps.student_concepts sc
    join traps.concepts c on c.concept_id = sc.concept_id
    where sc.student_id = v_student
      and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects));

    if v_concept_count >= v_limit then
      return v_limit;
    end if;
  end if;

  if v_include_qbank then
    select count(*)::int
    into v_qbank_count
    from traps.bank_pool_flags(v_student, p_subjects, null, 'any') f
    join traps.anki_exportable_items(v_student) x on x.item_id = f.item_id
    where not f.held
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
      );
  end if;

  return least(v_concept_count + v_qbank_count, v_limit);
end;
$$;

revoke all on function traps.anki_export_count(text[], text[], text[], int)
  from public, authenticated, anon, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function traps.anki_export_count(text[], text[], text[], int)
  to recall_web;

commit;
