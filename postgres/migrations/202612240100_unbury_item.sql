-- Add traps.unbury_item(uuid) so students can undo "Skip today" directly from the inline banner.
begin;

create or replace function traps.unbury_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_item is null then raise exception 'item required' using errcode='22023'; end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 update traps.item_deferrals
 set buried_until = null, updated_at = clock_timestamp()
 where student_id = v_student and item_id = p_item;

 delete from traps.item_deferrals
 where student_id = v_student and item_id = p_item
   and suspended_at is null
   and buried_until is null;

 return jsonb_build_object('itemId', p_item, 'buriedUntil', null);
end;
$$;

revoke all on function traps.unbury_item(uuid) from public;
grant execute on function traps.unbury_item(uuid) to recall_web;

commit;
