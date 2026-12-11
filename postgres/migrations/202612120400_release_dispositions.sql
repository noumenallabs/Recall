begin;

-- Editorial flags are on immutable versions. Review and rights are still required:
-- resolution is a separate action, not an approval, and never applies to a new version.
create table gate.release_dispositions (
 version_id uuid not null references gate.versions(id),
 flag text not null check (flag in ('key_doubtful','multi_key','chatgpt_clinical_gate')),
 lead_id uuid not null references gate.members(user_id),
 evidence text not null check (length(btrim(evidence)) between 8 and 4000),
 created_at timestamptz not null default clock_timestamp(),
 primary key (version_id,flag)
);
revoke all on gate.release_dispositions from public, anon, authenticated, recall_web, recall_agent, recall_lead, recall_student, recall_ai_reviewer, recall_auth_runtime;
create trigger release_dispositions_immutable before update or delete on gate.release_dispositions
 for each row execute function gate.no_mutation();

create function gate.release_blockers(p_version uuid,p_body jsonb) returns text[]
language plpgsql stable set search_path=pg_catalog,gate as $$
begin
 if not (p_body ? 'flags') then return '{}'; end if;
 if jsonb_typeof(p_body->'flags') is distinct from 'array' then return array['invalid_flags']; end if;
 if exists(select 1 from jsonb_array_elements(p_body->'flags') as f(value)
           where jsonb_typeof(value)<>'string' or (value #>> '{}') !~ '^[a-z][a-z0-9_]{0,63}$')
 then return array['invalid_flags']; end if;
 return array(
  select distinct flag
  from jsonb_array_elements_text(p_body->'flags') as f(flag)
  where flag in ('held_clinical','held_editorial','duplicate','image_ref')
     or (flag in ('key_doubtful','multi_key','chatgpt_clinical_gate') and not exists(
          select 1 from gate.release_dispositions d where d.version_id=p_version and d.flag=f.flag))
  order by flag
 );
end;
$$;
revoke execute on function gate.release_blockers(uuid,jsonb) from public, anon, authenticated;

create function study_api.resolve_release_hold(p_version uuid,p_flag text,p_evidence text) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare b jsonb;
begin
 if not study_api.can_view_readiness() then raise exception 'verified lead required' using errcode='42501'; end if;
 if p_flag is null or p_flag not in ('key_doubtful','multi_key','chatgpt_clinical_gate') or
    coalesce(length(btrim(p_evidence)),0) not between 8 and 4000
 then raise exception 'invalid release disposition or evidence' using errcode='22023'; end if;
 perform 1 from gate.items
 where current_version_id=p_version and kind='question' and purpose='normal'
       and retired_at is null and quarantined_at is null for update;
 if not found then raise exception 'current question version required' using errcode='55000'; end if;
 select body into b from gate.versions where id=p_version;
 if not (p_flag=any(gate.release_blockers(p_version,b))) or not exists(
   select 1 from gate.status where current_version_id=p_version and status='approved' and basis='clinician')
 then raise exception 'an unresolved flag and clinician approval of this version are required' using errcode='55000'; end if;
 insert into gate.release_dispositions(version_id,flag,lead_id,evidence)
 values(p_version,p_flag,gate.actor(),btrim(p_evidence));
end;
$$;
revoke execute on function study_api.resolve_release_hold(uuid,text,text) from public, anon, authenticated;
grant execute on function study_api.resolve_release_hold(uuid,text,text) to recall_lead;

-- A flagged draft belongs in the clinician/editor path, not another AI vote.
-- Existing reviews and the active release are deliberately left untouched.
create function gate.no_ai_for_release_holds() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if (select cardinality(gate.release_blockers(v.id,v.body))>0 from gate.versions v where v.id=new.version_id)
 then raise exception 'version has unresolved release flags' using errcode='55000'; end if;
 return new;
end;
$$;
revoke execute on function gate.no_ai_for_release_holds() from public, anon, authenticated;
create trigger reviews_unresolved_flags_clinician before insert on gate.reviews
 for each row when (new.model is not null) execute function gate.no_ai_for_release_holds();

create or replace function study_api.ai_review_queue(p_limit integer)
returns table(item_id uuid,version_id uuid,kind text,tier text,body jsonb)
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members m where m.user_id=gate.actor() and m.role='ai_reviewer'
  and m.credential_verified_at is not null and not exists(
    select 1 from recall_auth."user" u where u.id=m.user_id and u."disabledAt" is not null))
 then raise exception 'not permitted' using errcode='42501'; end if;
 return query
  select i.id,v.id,i.kind,i.tier,v.body
  from gate.items i join gate.versions v on v.id=i.current_version_id join gate.status s on s.id=i.id
  where s.status='in_review' and i.purpose='normal' and i.retired_at is null and i.quarantined_at is null
    and not (i.kind='question' and v.body ? 'formatVersion')
    and cardinality(gate.release_blockers(v.id,v.body))=0
    and not exists(select 1 from gate.reviews r where r.version_id=v.id and r.reviewer_id=gate.actor())
  order by i.id limit least(greatest(p_limit,1),500);
end;
$$;

create or replace function study_api.release(p_versions uuid[]) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare r uuid; found_count integer;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin')
               and credential_verified_at is not null)
 then raise exception 'not permitted' using errcode='42501'; end if;
 if coalesce(cardinality(p_versions),0)=0 then raise exception 'empty release'; end if;
 perform pg_advisory_xact_lock(hashtext('gate.release'));
 perform id from gate.items where current_version_id=any(p_versions) order by id for update;
 select count(*) into found_count
 from gate.items i join gate.status s on s.id=i.id
 join gate.versions v on v.id=i.current_version_id join gate.rights_attestations a on a.version_id=v.id
 where v.id=any(p_versions) and s.status='approved' and i.purpose='normal'
   and v.body->>'slot' is distinct from 'transfer-proposal'
   and cardinality(gate.release_blockers(v.id,v.body))=0;
 if found_count<>cardinality(p_versions) then raise exception 'release contains unresolved, ineligible or duplicate versions' using errcode='55000'; end if;
 insert into gate.releases(created_by) values(gate.actor()) returning id into r;
 insert into gate.release_items(release_id,item_id,version_id)
  select r,id,current_version_id from gate.items where current_version_id=any(p_versions);
 insert into gate.active_release(singleton,release_id) values(true,r)
  on conflict(singleton) do update set release_id=excluded.release_id;
 return r;
end;
$$;

-- Preserve the existing API shape. The active-release count is a snapshot, not
-- eligibility for a new release. Status can now distinguish the two.
create or replace function study_api.release_readiness()
returns table(notes int,questions int,in_review int,rejected int,approved int,
 missing_rights int,eligible int,released int,verified_reviewers int)
language plpgsql stable security definer set search_path=pg_catalog,gate as $$
begin
 if not study_api.can_view_readiness() then raise exception 'verified medical lead required' using errcode='42501'; end if;
 return query select
  count(*) filter(where i.kind='note')::int,
  count(*) filter(where i.kind='question')::int,
  count(*) filter(where s.status='in_review')::int,
  count(*) filter(where s.status='rejected')::int,
  count(*) filter(where s.status='approved')::int,
  count(*) filter(where s.status='approved' and a.version_id is null)::int,
  count(*) filter(where s.status='approved' and v.body->>'slot' is distinct from 'transfer-proposal'
   and a.version_id is not null and cardinality(gate.release_blockers(v.id,v.body))=0)::int,
  count(*) filter(where s.status='approved' and v.body->>'slot' is distinct from 'transfer-proposal'
   and a.version_id is not null and ri.version_id is not null)::int,
  (select count(*)::int from gate.members m join recall_auth."user" u on u.id=m.user_id
   where m.role='reviewer' and m.credential_verified_at is not null and u."disabledAt" is null)
 from gate.items i join gate.status s on s.id=i.id join gate.versions v on v.id=i.current_version_id
 left join gate.rights_attestations a on a.version_id=v.id left join gate.active_release ar on true
 left join gate.release_items ri on ri.release_id=ar.release_id and ri.item_id=i.id and ri.version_id=v.id
 where i.purpose='normal';
end;
$$;

-- Fill gaps in the fixed public label list with currently released names, not
-- draft concepts. Return no question body, key, or private study information.
create function traps.released_concept_labels(p_query text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare q text := lower(btrim(coalesce(p_query,''))); result jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if length(q) not between 2 and 80 then raise exception 'invalid concept search' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.concept_id,'t',c.title,'s',c.subject,'a','[]'::jsonb)
     order by c.rank,c.title,c.concept_id),'[]'::jsonb) into result
 from (
  select c.concept_id,c.title,c.subject,
    case when lower(c.title)=q then 0
         when exists(select 1 from unnest(c.aliases) a where lower(a)=q) then 1
         when starts_with(lower(c.title),q) then 2 else 3 end as rank
  from traps.concepts c
  where (strpos(lower(c.title),q)>0
         or exists (select 1 from unnest(c.aliases) a where strpos(lower(a),q)>0))
    and exists (select 1 from traps.published p where p.concept_id=c.concept_id and p.kind='question')
  order by rank,c.title,c.concept_id limit 8
 ) c;
 return result;
end;
$$;
revoke execute on function traps.released_concept_labels(text) from public, anon, authenticated;
grant execute on function traps.released_concept_labels(text) to recall_web;

commit;
