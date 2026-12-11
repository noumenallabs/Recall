-- Corrections to an item still in review. Same rules as study_api.revise_rejected: a verified lead or
-- admin, a reason, the exact current version, and a revision_log row; the new version starts in review
-- with no reviews. Used to apply editor fixes from a review round before the corrected text is reviewed.
begin;
create function study_api.revise_in_review(p_item uuid,p_current uuid,p_body jsonb,p_reason text) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare revised uuid;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if nullif(btrim(p_reason),'') is null or length(p_reason)>1000 or coalesce(jsonb_typeof(p_body),'')<>'object' then raise exception 'invalid correction' using errcode='22023'; end if;
 perform 1 from gate.items where id=p_item and current_version_id=p_current and quarantined_at is null and retired_at is null for update;
 if not found or not exists(select 1 from gate.status where id=p_item and status='in_review') then raise exception 'not a current in-review item' using errcode='55000'; end if;
 insert into gate.versions(item_id,body) values(p_item,p_body) returning id into revised;
 insert into gate.revision_log(version_id,previous_version_id,lead_id,reason) values(revised,p_current,gate.actor(),btrim(p_reason));
 update gate.items set current_version_id=revised where id=p_item;
 return revised;
end;
$$;
revoke execute on function study_api.revise_in_review(uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function study_api.revise_in_review(uuid,uuid,jsonb,text) to recall_lead;
commit;
