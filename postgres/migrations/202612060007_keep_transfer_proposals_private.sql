BEGIN;
-- Keep unassigned transfer proposals out of the practice release even after review and rights.
-- Exact-version reviewers can still see them. No automatic conversion into an assessment item.
create or replace function study_api.release(p_versions uuid[]) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare r uuid; found_count integer;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role='lead_reviewer' and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if coalesce(cardinality(p_versions),0)=0 then raise exception 'empty release'; end if;
 perform id from gate.items where current_version_id=any(p_versions) order by id for update;
 select count(*) into found_count from gate.items i join gate.status s on s.id=i.id where i.current_version_id=any(p_versions) and s.status='approved' and i.purpose='normal' and exists(select 1 from gate.versions v join gate.rights_attestations a on a.version_id=v.id where v.id=i.current_version_id and v.body->>'slot' is distinct from 'transfer-proposal');
 if found_count<>cardinality(p_versions) then raise exception 'release contains ineligible or duplicate items' using errcode='55000'; end if;
 insert into gate.releases(created_by) values(gate.actor()) returning id into r;
 insert into gate.release_items(release_id,item_id,version_id) select r,id,current_version_id from gate.items where current_version_id=any(p_versions);
 insert into gate.active_release(singleton,release_id) values(true,r) on conflict(singleton) do update set release_id=excluded.release_id;
 return r;
end;
$$;
create or replace function study_api.published() returns table(item_id uuid, kind text, body jsonb)
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return query select i.id,i.kind,v.body from gate.active_release a join gate.release_items ri on ri.release_id=a.release_id
 join gate.items i on i.id=ri.item_id and i.current_version_id=ri.version_id join gate.versions v on v.id=ri.version_id
 join gate.status s on s.id=i.id where i.purpose='normal' and v.body->>'slot' is distinct from 'transfer-proposal' and s.status='approved' and exists(select 1 from gate.rights_attestations a where a.version_id=v.id) order by i.id;
end;
$$;

CREATE OR REPLACE FUNCTION study_api.release_readiness()
 RETURNS TABLE(notes int, questions int, in_review int, rejected int, approved int,
  missing_rights int, eligible int, released int, verified_reviewers int)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,gate AS $$
BEGIN
 IF NOT study_api.can_view_readiness() THEN
  RAISE EXCEPTION 'verified medical lead required' USING ERRCODE='42501';
 END IF;
 RETURN QUERY SELECT
  count(*) FILTER(WHERE i.kind='note')::int,
  count(*) FILTER(WHERE i.kind='question')::int,
  count(*) FILTER(WHERE s.status='in_review')::int,
  count(*) FILTER(WHERE s.status='rejected')::int,
  count(*) FILTER(WHERE s.status='approved')::int,
  count(*) FILTER(WHERE s.status='approved' AND a.version_id IS NULL)::int,
  count(*) FILTER(WHERE s.status='approved' AND v.body->>'slot' IS DISTINCT FROM 'transfer-proposal' AND a.version_id IS NOT NULL)::int,
  count(*) FILTER(WHERE s.status='approved' AND v.body->>'slot' IS DISTINCT FROM 'transfer-proposal' AND a.version_id IS NOT NULL AND ri.version_id IS NOT NULL)::int,
  (SELECT count(*)::int FROM gate.members m JOIN recall_auth."user" u ON u.id=m.user_id
   WHERE m.role='reviewer' AND m.credential_verified_at IS NOT NULL AND u."disabledAt" IS NULL)
 FROM gate.items i JOIN gate.status s ON s.id=i.id
 JOIN gate.versions v ON v.id=i.current_version_id
 LEFT JOIN gate.rights_attestations a ON a.version_id=i.current_version_id
 LEFT JOIN gate.active_release ar ON true
 LEFT JOIN gate.release_items ri ON ri.release_id=ar.release_id AND ri.item_id=i.id AND ri.version_id=i.current_version_id
 WHERE i.purpose='normal';
END;
$$;

COMMIT;
