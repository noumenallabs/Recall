begin;

-- Release readiness detail for the medical lead (docs/UX-AUDIT-FIXES.md, P1 "Lead").
-- The summary totals overlap (approved includes eligible, which includes released), so the lead
-- could not tell whether two equal numbers were the same versions. This read-only function
-- returns the differences between them and the reasons approved versions are held back.
-- It cannot approve, clear or publish anything.
create function study_api.release_readiness_detail() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate as $$
begin
 if not study_api.can_view_readiness() then raise exception 'verified medical lead required' using errcode='42501'; end if;
 return (
  with cur as (
   select i.id, i.kind, s.status, v.id as version_id, v.body,
    a.version_id is not null as attested,
    v.body->>'slot' is not distinct from 'transfer-proposal' as transfer,
    gate.release_blockers(v.id, v.body) as blockers,
    ri.version_id is not null as released
   from gate.items i join gate.status s on s.id = i.id join gate.versions v on v.id = i.current_version_id
   left join gate.rights_attestations a on a.version_id = v.id
   left join gate.active_release ar on true
   left join gate.release_items ri on ri.release_id = ar.release_id and ri.item_id = i.id and ri.version_id = v.id
   where i.purpose = 'normal'
  ), approved as (
   select * from cur where status = 'approved' and not transfer
  )
  select jsonb_build_object(
   'eligibleNotReleased', (select count(*)::int from approved where attested and cardinality(blockers) = 0 and not released),
   'releasedNowBlocked', (select count(*)::int from approved where released and cardinality(blockers) > 0),
   'approvedHeld', (select count(*)::int from approved where attested and cardinality(blockers) > 0),
   'transferProposals', (select count(*)::int from cur where status = 'approved' and transfer),
   -- Items in the active release whose released version is no longer the current one.
   'supersededInRelease', (select count(*)::int from gate.active_release ar
     join gate.release_items ri on ri.release_id = ar.release_id
     join gate.items i on i.id = ri.item_id
     where i.current_version_id is distinct from ri.version_id),
   'holdReasons', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'count', r.n) order by r.n desc, r.reason)
     from (select b.reason, count(*)::int as n from approved, unnest(approved.blockers) as b(reason)
       where attested group by b.reason) r), '[]'::jsonb),
   'byKind', coalesce((select jsonb_object_agg(k.kind, jsonb_build_object('approved', k.approved, 'released', k.released))
     from (select kind, count(*)::int as approved, count(*) filter (where released)::int as released
       from approved group by kind) k), '{}'::jsonb)
  )
 );
end;
$$;

revoke execute on function study_api.release_readiness_detail() from public, anon, authenticated;
grant execute on function study_api.release_readiness_detail() to recall_web;

commit;
