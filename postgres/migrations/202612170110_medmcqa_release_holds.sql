begin;

-- MedMCQA (S222) questions reach students only in original wording, with every option explained.
-- The owner decided on 2026-12-17 to show MedMCQA to students (PROJECT_STATE.md). Its questions come
-- from coaching mock tests and past papers, so each one is rewritten in original words before release:
-- a version without the reworded flag is held as medmcqa_not_reworded. A version with an empty option
-- explanation is held as missing_option_rationale, and key_unverified is held with no disposition.
-- Clearable holds (key_doubtful, multi_key) work as for any other question. These blockers feed the
-- AI review queue, the AI review trigger, readiness and new releases.
create function gate.is_medmcqa_body(p_body jsonb) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(upper(btrim(p_body#>>'{provenance,sourceId}'))='S222',false)
     or coalesce(lower(btrim(p_body#>>'{provenance,batch}'))='medmcqa',false)
$$;
revoke execute on function gate.is_medmcqa_body(jsonb) from public, anon, authenticated;

create or replace function gate.release_blockers(p_version uuid,p_body jsonb) returns text[]
language plpgsql stable set search_path=pg_catalog,gate as $$
declare blockers text[] := '{}';
        medmcqa boolean := gate.is_medmcqa_body(p_body);
begin
 if medmcqa then
  if not coalesce(jsonb_typeof(p_body->'flags')='array' and p_body->'flags' @> '["reworded"]'::jsonb,false) then
   blockers := array['medmcqa_not_reworded'];
  end if;
  if p_body ? 'stem' then
   if jsonb_typeof(p_body->'options') is distinct from 'array' then
    blockers := array_append(blockers,'missing_option_rationale');
   elsif jsonb_array_length(p_body->'options')<2 or exists(
    select 1 from jsonb_array_elements(p_body->'options') as o(value)
    where jsonb_typeof(o.value->'rationale') is distinct from 'string'
       or not coalesce((o.value->>'rationale') ~ '[^[:space:]]',false)
   ) then
    blockers := array_append(blockers,'missing_option_rationale');
   end if;
  end if;
 end if;

 if p_body ? 'flags' then
  if jsonb_typeof(p_body->'flags') is distinct from 'array' then
   blockers := array_append(blockers,'invalid_flags');
  elsif exists(
   select 1 from jsonb_array_elements(p_body->'flags') as f(value)
   where jsonb_typeof(f.value)<>'string' or (f.value #>> '{}') !~ '^[a-z][a-z0-9_]{0,63}$'
  ) then
   blockers := array_append(blockers,'invalid_flags');
  else
   blockers := blockers || array(
    select f.flag
    from jsonb_array_elements_text(p_body->'flags') as f(flag)
    where f.flag in ('held_clinical','held_editorial','duplicate','image_ref')
       or (medmcqa and f.flag='key_unverified')
       or (f.flag in ('key_doubtful','multi_key','chatgpt_clinical_gate') and not exists(
            select 1 from gate.release_dispositions d where d.version_id=p_version and d.flag=f.flag))
   );
  end if;
 end if;
 return array(select distinct b.reason from unnest(blockers) as b(reason) order by b.reason);
end;
$$;
revoke execute on function gate.release_blockers(uuid,jsonb) from public, anon, authenticated;

-- A revision replaces the body; it must not remove the hold by dropping provenance.
create function gate.keep_medmcqa_source() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not gate.is_medmcqa_body(new.body) and exists(
  select 1 from gate.items i join gate.versions v on v.id=i.current_version_id
  where i.id=new.item_id and gate.is_medmcqa_body(v.body)
 ) then
  raise exception 'MedMCQA provenance must be retained on a revision' using errcode='55000';
 end if;
 return new;
end;
$$;
revoke execute on function gate.keep_medmcqa_source() from public, anon, authenticated;
create trigger versions_keep_medmcqa_source before insert on gate.versions
 for each row execute function gate.keep_medmcqa_source();

commit;
