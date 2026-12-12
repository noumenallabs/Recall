-- The owner decided there is no human review step: the AI final review is the last check for questions
-- held by the flags key_doubtful, multi_key and chatgpt_clinical_gate (see docs/HELD-REVIEW.md).
--
-- study_api.resolve_release_hold_ai: a verified lead or admin records the disposition of one such flag on
-- one exact current question version, with the AI review as the evidence. It does not approve anything:
-- the version still needs an AI approval (the review trigger now lets one through) and rights before release.
-- held_clinical, held_editorial, duplicate and image_ref still have no disposition.
--
-- study_api.revise_approved: the same correction path as revise_in_review, for an approved item. The new
-- version starts in review with no reviews, and a disposition never carries over to it.
begin;
create function study_api.resolve_release_hold_ai(p_version uuid,p_flag text,p_evidence text) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare b jsonb;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null)
 then raise exception 'not permitted' using errcode='42501'; end if;
 if p_flag is null or p_flag not in ('key_doubtful','multi_key','chatgpt_clinical_gate') or
    coalesce(length(btrim(p_evidence)),0) not between 8 and 4000
 then raise exception 'invalid release disposition or evidence' using errcode='22023'; end if;
 perform 1 from gate.items
 where current_version_id=p_version and kind='question' and purpose='normal'
       and retired_at is null and quarantined_at is null for update;
 if not found then raise exception 'current question version required' using errcode='55000'; end if;
 select body into b from gate.versions where id=p_version;
 if not (p_flag=any(gate.release_blockers(p_version,b))) then raise exception 'flag is not an unresolved hold on this version' using errcode='55000'; end if;
 insert into gate.release_dispositions(version_id,flag,lead_id,evidence)
 values(p_version,p_flag,gate.actor(),'AI final review: '||btrim(p_evidence));
end;
$$;
revoke execute on function study_api.resolve_release_hold_ai(uuid,text,text) from public, anon, authenticated;
grant execute on function study_api.resolve_release_hold_ai(uuid,text,text) to recall_lead;

create function study_api.revise_approved(p_item uuid,p_current uuid,p_body jsonb,p_reason text) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare revised uuid;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if nullif(btrim(p_reason),'') is null or length(p_reason)>1000 or coalesce(jsonb_typeof(p_body),'')<>'object' then raise exception 'invalid correction' using errcode='22023'; end if;
 perform 1 from gate.items where id=p_item and current_version_id=p_current and quarantined_at is null and retired_at is null for update;
 if not found or not exists(select 1 from gate.status where id=p_item and status='approved') then raise exception 'not a current approved item' using errcode='55000'; end if;
 insert into gate.versions(item_id,body) values(p_item,p_body) returning id into revised;
 insert into gate.revision_log(version_id,previous_version_id,lead_id,reason) values(revised,p_current,gate.actor(),btrim(p_reason));
 update gate.items set current_version_id=revised where id=p_item;
 return revised;
end;
$$;
revoke execute on function study_api.revise_approved(uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function study_api.revise_approved(uuid,uuid,jsonb,text) to recall_lead;
commit;
