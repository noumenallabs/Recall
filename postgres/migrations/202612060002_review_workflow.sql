begin;
alter table gate.reviews add column checklist boolean[], add column elapsed_seconds integer;
revoke execute on function study_api.review(uuid,text,text) from authenticated;
revoke execute on function study_api.review_queue() from authenticated;

create function study_api.review_entries() returns table(item_id uuid,version_id uuid,kind text,tier text,body jsonb)
language sql security definer set search_path=pg_catalog,gate as $$
  select q.item_id,q.version_id,i.kind,q.tier,q.body
  from study_api.review_queue() q join gate.items i on i.id=q.item_id
$$;
create function study_api.submit_review(p_version uuid,p_decision text,p_rationale text,p_checklist boolean[],p_elapsed_seconds integer) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if p_decision is null or p_decision not in ('approve','reject')
    or p_rationale is null or nullif(btrim(p_rationale),'') is null or length(p_rationale)>4000
    or cardinality(p_checklist) is distinct from 3 or array_ndims(p_checklist) is distinct from 1 or array_position(p_checklist,null) is not null
    or p_elapsed_seconds is null or p_elapsed_seconds not between 0 and 14400
    or (p_decision='approve' and not (true=all(p_checklist)))
 then raise exception 'Checklist, rationale or duration invalid' using errcode='22023'; end if;
 -- The first migration's function is owner-only now. It normally writes the ledger record.
 -- Reimplement the checked insert here to retain the ledger's immutability.
 declare m gate.members; s text;
 begin
  select * into m from gate.members where user_id=gate.actor() for share;
  if not found or m.role not in ('reviewer','lead_reviewer') or m.credential_verified_at is null then raise exception 'not permitted' using errcode='42501'; end if;
  perform 1 from gate.items where current_version_id=p_version and quarantined_at is null and retired_at is null for update;
  if not found then raise exception 'stale or unavailable version' using errcode='55000'; end if;
  select status into s from gate.status where current_version_id=p_version;
  if s<>'in_review' then raise exception 'not accepting reviews' using errcode='55000'; end if;
  insert into gate.reviews(version_id,reviewer_id,lead_at_review,decision,rationale,checklist,elapsed_seconds)
   values(p_version,m.user_id,m.role='lead_reviewer',p_decision,btrim(p_rationale),p_checklist,p_elapsed_seconds);
 end;
end;
$$;
-- A rejection is retained. Correcting it begins a new version and requires fresh approvals.
create function study_api.revise_rejected(p_item uuid,p_current uuid,p_body jsonb,p_reason text) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare revised uuid;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role='lead_reviewer' and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if nullif(btrim(p_reason),'') is null or length(p_reason)>1000 or coalesce(jsonb_typeof(p_body),'')<>'object' then raise exception 'invalid correction' using errcode='22023'; end if;
 perform 1 from gate.items where id=p_item and current_version_id=p_current for update;
 if not found or not exists(select 1 from gate.status where id=p_item and status='rejected') then raise exception 'not a current rejected item' using errcode='55000'; end if;
 insert into gate.versions(item_id,body) values(p_item,p_body) returning id into revised;
 insert into gate.revision_log(version_id,previous_version_id,lead_id,reason) values(revised,p_current,gate.actor(),btrim(p_reason));
 update gate.items set current_version_id=revised where id=p_item;
 return revised;
end;
$$;
create table gate.revision_log(version_id uuid primary key references gate.versions,previous_version_id uuid not null references gate.versions,lead_id uuid not null references gate.members,reason text not null,created_at timestamptz not null default clock_timestamp());
create trigger revision_log_immutable before update or delete on gate.revision_log for each row execute function gate.no_mutation();
revoke execute on function study_api.review_entries(),study_api.submit_review(uuid,text,text,boolean[],integer),study_api.revise_rejected(uuid,uuid,jsonb,text) from public,anon;
grant execute on function study_api.review_entries(),study_api.submit_review(uuid,text,text,boolean[],integer),study_api.revise_rejected(uuid,uuid,jsonb,text) to authenticated;
commit;
