begin;

-- The AI reviewer's work queue: current versions still in review that this reviewer has not reviewed.
-- Only a verified ai_reviewer may call it. Items that another model or a human has approved or rejected
-- are no longer in review, so they drop out for everyone. Bodies are returned to the reviewer only.
create function study_api.ai_review_queue(p_limit integer) returns table(item_id uuid, version_id uuid, kind text, tier text, body jsonb)
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members m where m.user_id=gate.actor() and m.role='ai_reviewer' and m.credential_verified_at is not null) then
  raise exception 'not permitted' using errcode='42501';
 end if;
 return query
  select i.id, v.id, i.kind, i.tier, v.body
  from gate.items i
  join gate.versions v on v.id=i.current_version_id
  join gate.status s on s.id=i.id
  where s.status='in_review' and i.purpose='normal' and i.quarantined_at is null and i.retired_at is null
   and not exists(select 1 from gate.reviews r where r.version_id=v.id and r.reviewer_id=gate.actor())
  order by i.id
  limit least(greatest(p_limit,1),500);
end;
$$;
revoke execute on function study_api.ai_review_queue(integer) from public, anon, authenticated;
grant execute on function study_api.ai_review_queue(integer) to recall_agent;

commit;
