-- Split /bank contrast loading:
--   1. traps.count_released_contrasts(): integer count of released contrast cards without joining concepts or reading v.body JSONB.
--   2. traps.list_released_contrast_summaries(): projected /bank list fields only (omitting versionId, conceptA, conceptB, sources).
-- Leaves traps.list_released_contrasts() intact for contrast_card_for_concept(), contrast_set(), and /contrast/[cardId].

begin;

create or replace function traps.count_released_contrasts() returns int
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select count(*)::int
  from gate.active_release ar
  join gate.release_items ri on ri.release_id = ar.release_id
  join gate.items i on i.id = ri.item_id and i.current_version_id = ri.version_id and i.kind = 'contrast'
  join gate.status s on s.id = i.id
  where i.purpose = 'normal' and s.status = 'approved'
    and exists(select 1 from gate.rights_attestations ra where ra.version_id = ri.version_id)
 ), 0);
end;
$$;

create or replace function traps.list_released_contrast_summaries() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'cardId', i.id,
   'titleA', coalesce(ca.title, v.body->>'titleA', v.body->>'conceptA'),
   'titleB', coalesce(cb.title, v.body->>'titleB', v.body->>'conceptB'),
   'subject', coalesce(ca.subject, cb.subject, v.body->>'subject'),
   'rows', coalesce(v.body->'rows', '[]'::jsonb),
   'tell', v.body->>'tell',
   'reviewBasis', s.basis
  ) order by i.id)
  from gate.active_release ar
  join gate.release_items ri on ri.release_id = ar.release_id
  join gate.items i on i.id = ri.item_id and i.current_version_id = ri.version_id and i.kind = 'contrast'
  join gate.versions v on v.id = ri.version_id
  join gate.status s on s.id = i.id
  left join traps.concepts ca on ca.concept_id = v.body->>'conceptA'
  left join traps.concepts cb on cb.concept_id = v.body->>'conceptB'
  where i.purpose = 'normal' and s.status = 'approved'
    and exists(select 1 from gate.rights_attestations ra where ra.version_id = v.id)
 ), '[]'::jsonb);
end;
$$;

revoke all on function
 traps.count_released_contrasts(),
 traps.list_released_contrast_summaries()
from public, authenticated, anon;

grant execute on function
 traps.count_released_contrasts(),
 traps.list_released_contrast_summaries()
to recall_web;

commit;
