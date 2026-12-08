begin;
create schema gate;
create schema study_api;
revoke all on schema gate from public;
revoke all on schema study_api from public;
-- Supabase provides these roles; local test bootstrap creates stand-ins.
grant usage on schema study_api to authenticated, anon;
alter default privileges in schema study_api revoke execute on functions from public;
create table gate.members (
 user_id uuid primary key, role text not null check(role in ('student','reviewer','lead_reviewer','admin','agent_service')),
 credential_verified_at timestamptz
);
create table gate.sources (
 id text primary key, name text not null, url text not null, category text not null,
 phase text not null, intended_use text not null, constraint_note text not null,
 registry_metadata jsonb not null
);
create table gate.source_permissions (
 source_id text primary key references gate.sources(id), status text not null check(status in ('unverified','not_applicable','redistributable','link_only')),
 evidence_locator text, check(status <> 'redistributable' or nullif(btrim(evidence_locator),'') is not null)
);
create table gate.items (
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('note','question')),
 tier text not null check(tier in ('A','B','C')), purpose text not null check(purpose in ('normal','holdout','planted')),
 current_version_id uuid, quarantined_at timestamptz, retired_at timestamptz
);
create table gate.versions (
 id uuid primary key default gen_random_uuid(), item_id uuid not null references gate.items,
 body jsonb not null check(jsonb_typeof(body)='object'), body_hash text not null,
 created_at timestamptz not null default clock_timestamp(), unique(item_id,id)
);
create function gate.hash_version() returns trigger language plpgsql set search_path=pg_catalog as $$
begin new.body_hash := encode(sha256(convert_to(new.body::text,'UTF8')),'hex'); return new; end;
$$;
create trigger versions_set_hash before insert on gate.versions for each row execute function gate.hash_version();
alter table gate.items add constraint current_version_fkey foreign key(id,current_version_id) references gate.versions(item_id,id);
create table gate.reviews (
 version_id uuid not null references gate.versions, reviewer_id uuid not null references gate.members,
 lead_at_review boolean not null, decision text not null check(decision in ('approve','reject')),
 rationale text not null check(length(btrim(rationale))>0 and length(rationale)<=4000),
 created_at timestamptz not null default clock_timestamp(), primary key(version_id,reviewer_id)
);
create table gate.rights_attestations (
 version_id uuid primary key references gate.versions, lead_id uuid not null references gate.members,
 evidence text not null check(length(btrim(evidence)) between 8 and 4000), created_at timestamptz not null default clock_timestamp()
);
create table gate.releases (id uuid primary key default gen_random_uuid(), created_by uuid not null references gate.members, created_at timestamptz default clock_timestamp());
create table gate.release_items (release_id uuid references gate.releases, item_id uuid, version_id uuid not null, primary key(release_id,item_id), foreign key(item_id,version_id) references gate.versions(item_id,id));
create table gate.active_release (singleton boolean primary key default true check(singleton), release_id uuid not null references gate.releases);
create function gate.no_mutation() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'immutable ledger' using errcode='55000'; end;
$$;
create trigger versions_immutable before update or delete on gate.versions for each row execute function gate.no_mutation();
create trigger reviews_immutable before update or delete on gate.reviews for each row execute function gate.no_mutation();
create trigger rights_immutable before update or delete on gate.rights_attestations for each row execute function gate.no_mutation();
create function gate.actor() returns uuid language sql stable set search_path=pg_catalog as $$
select nullif((nullif(current_setting('request.jwt.claims', true),'')::jsonb ->> 'sub'),'')::uuid
$$;
create function gate.role_of() returns text language sql stable set search_path=pg_catalog,gate as $$
select m.role from gate.members m where m.user_id=gate.actor()
$$;
-- Derived status always follows the current version, never an editable flag.
create view gate.status as
select i.id,i.current_version_id, case when i.retired_at is not null then 'retired'
when i.quarantined_at is not null then 'quarantined'
when i.current_version_id is null then 'draft'
when coalesce(a.rejected,false) then 'rejected'
when a.approved>=2 and (i.tier<>'A' or (a.subject_approved>=2 and a.lead_approved>=1)) then 'approved'
else 'in_review' end as status
from gate.items i left join lateral (
 select count(*) filter(where decision='approve') approved,
 count(*) filter(where decision='approve' and not lead_at_review) subject_approved,
 count(*) filter(where decision='approve' and lead_at_review) lead_approved,
 bool_or(decision='reject') rejected
 from gate.reviews where version_id=i.current_version_id
) a on true;
create function study_api.draft(p_kind text,p_tier text,p_purpose text,p_body jsonb,p_item uuid default null) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare v uuid; k uuid; i gate.items;
begin
 if gate.role_of() is distinct from 'agent_service' or p_purpose is distinct from 'normal' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_item is null then
  insert into gate.items(kind,tier,purpose) values(p_kind,p_tier,p_purpose) returning id into k;
 else
  select * into i from gate.items where id=p_item for update;
  if not found or i.purpose<>'normal' or i.retired_at is not null or i.quarantined_at is not null or i.kind is distinct from p_kind or i.tier is distinct from p_tier
     or exists(select 1 from gate.reviews where version_id=i.current_version_id)
  then raise exception 'not permitted' using errcode='42501'; end if;
  k:=i.id;
 end if;
 insert into gate.versions(item_id,body) values(k,p_body) returning id into v;
 update gate.items set current_version_id=v where id=k;
 return k;
end;
$$;
create function study_api.review_queue() returns table(item_id uuid, version_id uuid, tier text, body jsonb)
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('reviewer','lead_reviewer') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 return query select i.id,v.id,i.tier,v.body from gate.items i join gate.versions v on v.id=i.current_version_id
 join gate.status s on s.id=i.id
 where s.status='in_review' and not exists(select 1 from gate.reviews r where r.version_id=v.id and r.reviewer_id=gate.actor())
 order by v.created_at,v.id limit 100;
end;
$$;
create function study_api.review(p_version uuid,p_decision text,p_rationale text) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare m gate.members; s text;
begin
 select * into m from gate.members where user_id=gate.actor() for share;
 if not found or m.role not in ('reviewer','lead_reviewer') or m.credential_verified_at is null then raise exception 'not permitted' using errcode='42501'; end if;
 perform 1 from gate.items where current_version_id=p_version and quarantined_at is null and retired_at is null for update;
 if not found then raise exception 'stale or unavailable version' using errcode='55000'; end if;
 select status into s from gate.status where current_version_id=p_version;
 if s<>'in_review' then raise exception 'not accepting reviews' using errcode='55000'; end if;
 insert into gate.reviews(version_id,reviewer_id,lead_at_review,decision,rationale) values(p_version,m.user_id,m.role='lead_reviewer',p_decision,p_rationale);
end;
$$;
create function study_api.attest_rights(p_version uuid,p_evidence text) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role='lead_reviewer' and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if not exists(select 1 from gate.status where current_version_id=p_version and status='approved') then raise exception 'version not approved' using errcode='55000'; end if;
 insert into gate.rights_attestations(version_id,lead_id,evidence) values(p_version,gate.actor(),p_evidence);
end;
$$;
create function study_api.quarantine(p_item uuid) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role='lead_reviewer' and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 update gate.items set quarantined_at=clock_timestamp() where id=p_item and quarantined_at is null;
end;
$$;
create function study_api.release(p_versions uuid[]) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare r uuid; found_count integer;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role='lead_reviewer' and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if coalesce(cardinality(p_versions),0)=0 then raise exception 'empty release'; end if;
 perform id from gate.items where current_version_id=any(p_versions) order by id for update;
 select count(*) into found_count from gate.items i join gate.status s on s.id=i.id where i.current_version_id=any(p_versions) and s.status='approved' and i.purpose='normal' and exists(select 1 from gate.rights_attestations a where a.version_id=i.current_version_id);
 if found_count<>cardinality(p_versions) then raise exception 'release contains ineligible or duplicate items' using errcode='55000'; end if;
 insert into gate.releases(created_by) values(gate.actor()) returning id into r;
 insert into gate.release_items(release_id,item_id,version_id) select r,id,current_version_id from gate.items where current_version_id=any(p_versions);
 insert into gate.active_release(singleton,release_id) values(true,r) on conflict(singleton) do update set release_id=excluded.release_id;
 return r;
end;
$$;
create function study_api.published() returns table(item_id uuid, kind text, body jsonb)
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return query select i.id,i.kind,v.body from gate.active_release a join gate.release_items ri on ri.release_id=a.release_id
 join gate.items i on i.id=ri.item_id and i.current_version_id=ri.version_id join gate.versions v on v.id=ri.version_id
 join gate.status s on s.id=i.id where i.purpose='normal' and s.status='approved' and exists(select 1 from gate.rights_attestations a where a.version_id=v.id) order by i.id;
end;
$$;
revoke execute on all functions in schema study_api from public, anon;
grant execute on all functions in schema study_api to authenticated;
commit;
