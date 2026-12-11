begin;

-- Explicit format v1 is independent of any exam profile/session. Existing scalar
-- keys (including pair-shaped option text) remain scalar. Only new rows using a
-- format field are constrained here; historical rows and hashes aren't rewritten.
create function traps.question_answer_indices(p_body jsonb) returns int[]
language plpgsql immutable parallel safe set search_path=pg_catalog as $$
declare
 n int;
 kind text;
 key_value jsonb;
 index_value numeric;
 answer int[] := '{}';
 previous int := -1;
begin
 if jsonb_typeof(p_body) is distinct from 'object'
    or jsonb_typeof(p_body->'options') is distinct from 'array' then return null; end if;
 n := jsonb_array_length(p_body->'options');
 if n < 2 then return null; end if;

 if not p_body ?| array['formatVersion','selectionKind','answerIndices'] then
  key_value := p_body->'answerIndex';
  if jsonb_typeof(key_value) is distinct from 'number' then return null; end if;
  index_value := key_value::numeric;
  if index_value < 0 or index_value >= n or trunc(index_value) <> index_value then return null; end if;
  return array[index_value::int];
 end if;

 if p_body->'formatVersion' is distinct from '1'::jsonb or p_body ? 'answerIndex' or n > 12 then return null; end if;
 kind := p_body->>'selectionKind';
 if kind is null or kind not in ('single','multiple')
    or jsonb_typeof(p_body->'answerIndices') is distinct from 'array' then return null; end if;
 if (kind = 'single' and jsonb_array_length(p_body->'answerIndices') <> 1)
    or (kind = 'multiple' and jsonb_array_length(p_body->'answerIndices') not between 2 and n - 1) then return null; end if;
 if exists (
  select 1 from jsonb_array_elements(p_body->'options') as choice(value)
  where jsonb_typeof(choice.value) is distinct from 'object'
     or jsonb_typeof(choice.value->'text') is distinct from 'string'
     or jsonb_typeof(choice.value->'rationale') is distinct from 'string'
     or choice.value->>'text' !~ '[^[:space:]]'
     or choice.value->>'rationale' !~ '[^[:space:]]'
 ) then return null; end if;
 for key_value in select value from jsonb_array_elements(p_body->'answerIndices') loop
  if jsonb_typeof(key_value) is distinct from 'number' then return null; end if;
  index_value := key_value::numeric;
  if index_value <= previous or index_value >= n or trunc(index_value) <> index_value then return null; end if;
  previous := index_value::int;
  answer := array_append(answer, previous);
 end loop;
 return answer;
end;
$$;

create function traps.question_selection_kind(p_body jsonb) returns text
language sql immutable parallel safe set search_path=pg_catalog,traps as $$
 select case when traps.question_answer_indices(p_body) is not null
  then coalesce(p_body->>'selectionKind','single') end
$$;

create function gate.validate_question_format() returns trigger
language plpgsql set search_path=pg_catalog,gate,traps as $$
begin
 if new.body ?| array['formatVersion','selectionKind','answerIndices']
     and ((select kind from gate.items where id=new.item_id) is distinct from 'question'
       or traps.question_answer_indices(new.body) is null) then
  raise exception 'malformed versioned item key or answer options' using errcode='22023';
 end if;
 return new;
end;
$$;
create trigger versions_validate_question_format before insert on gate.versions
 for each row execute function gate.validate_question_format();

-- The existing independent AI reviewer submits one integer. Do not send
-- versioned items to it or let it accidentally reject a native question. Use
-- the existing clinician/date/rights/release policy until the blind reviewer
-- has a genuine set-valued contract, not a fabricated scalar approval.
create function gate.require_clinician_for_versioned_question() returns trigger
language plpgsql set search_path=pg_catalog,gate as $$
begin
 if new.model is not null and exists(
  select 1 from gate.versions v join gate.items i on i.id=v.item_id
  where v.id=new.version_id and i.kind='question' and v.body ? 'formatVersion'
 ) then
  raise exception 'versioned questions are reviewed by clinicians' using errcode='55000';
 end if;
 return new;
end;
$$;
create trigger reviews_versioned_question_clinician before insert on gate.reviews
 for each row execute function gate.require_clinician_for_versioned_question();

-- Preserve the prior role, disabled-user, visibility and reviewed-by filters.
create or replace function study_api.ai_review_queue(p_limit integer)
returns table(item_id uuid, version_id uuid, kind text, tier text, body jsonb)
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members m where m.user_id=gate.actor() and m.role='ai_reviewer' and m.credential_verified_at is not null
    and not exists(select 1 from recall_auth."user" u where u.id=m.user_id and u."disabledAt" is not null)) then
  raise exception 'not permitted' using errcode='42501';
 end if;
 return query
  select i.id, v.id, i.kind, i.tier, v.body
  from gate.items i
  join gate.versions v on v.id=i.current_version_id
  join gate.status s on s.id=i.id
  where s.status='in_review' and i.purpose='normal' and i.quarantined_at is null and i.retired_at is null
   and not (i.kind='question' and v.body ? 'formatVersion')
   and not exists(select 1 from gate.reviews r where r.version_id=v.id and r.reviewer_id=gate.actor())
  order by i.id
  limit least(greatest(p_limit,1),500);
end;
$$;

revoke execute on function traps.question_answer_indices(jsonb), traps.question_selection_kind(jsonb),
 gate.validate_question_format(), gate.require_clinician_for_versioned_question() from public, authenticated, anon;

commit;
