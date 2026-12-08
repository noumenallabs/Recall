-- Nightly Production Integrity Assertion (04_ARCHITECTURE.md §7, 02_MILESTONES.md M2 Gate)
-- Must return 0 rows in production. Any non-zero count triggers a stop-the-line founder alert.

select
  pi.id as item_id,
  pi.version_id,
  i.kind,
  i.tier,
  i.status,
  i.quarantined,
  i.retired,
  i.holdout,
  exists (select 1 from public.planted_items p where p.item_version_id = pi.version_id) as is_planted,
  (
    select count(distinct r.reviewer_id)
    from public.reviews r
    join public.reviewer_credentials rc on rc.user_id = r.reviewer_id
    where r.item_version_id = pi.version_id
      and r.decision = 'approve'
      and rc.credential_verified_at is not null
  ) as verified_approvals
from public.published_items pi
join public.items i on i.id = pi.id
where i.status <> 'approved'
   or i.quarantined = true
   or i.retired = true
   or i.holdout = true
   or exists (select 1 from public.planted_items p where p.item_version_id = pi.version_id)
   or (
     select count(distinct r.reviewer_id)
     from public.reviews r
     join public.reviewer_credentials rc on rc.user_id = r.reviewer_id
     where r.item_version_id = pi.version_id
       and r.decision = 'approve'
       and rc.credential_verified_at is not null
   ) < (
     case
       when i.kind = 'question' and i.tier = 'A' then 2
       when i.kind = 'question' and i.tier = 'B' then 2
       when i.kind = 'note' then 2
       else 1
     end
   );
