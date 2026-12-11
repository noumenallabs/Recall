-- Checks the active release for unresolved flags also on pre-migration versions.
-- Read-only: adopt the new release plan or explicitly quarantine the exact item
-- via the existing operator process. This migration does not change any release.
select ri.release_id,ri.item_id,ri.version_id,h.blockers
from gate.active_release ar
join gate.release_items ri on ri.release_id=ar.release_id
join gate.items i on i.id=ri.item_id and i.current_version_id=ri.version_id
join gate.versions v on v.id=ri.version_id
cross join lateral (select gate.release_blockers(v.id,v.body) as blockers) h
where cardinality(h.blockers)>0
order by ri.item_id;
