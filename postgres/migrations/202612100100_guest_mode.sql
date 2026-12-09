-- Guest mode: a visitor gets an anonymous Better Auth user and joins as a student.
-- Content rules are unchanged: students still see released, approved items only.
begin;
alter table recall_auth."user" add column "isAnonymous" boolean not null default false;
-- The anonymous plugin creates the user row itself. Invited users are still created by the owner.
grant insert (id,name,email,"emailVerified",image,"createdAt","updatedAt","isAnonymous") on recall_auth."user" to recall_auth_runtime;
-- The runtime may only create anonymous users: an invited (named) account is still owner-only.
create function recall_auth.runtime_inserts_guests_only() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 if not new."isAnonymous" and pg_has_role(current_user,'recall_auth_runtime','usage')
    and not (select rolsuper from pg_roles where rolname=current_user) then
  raise exception 'only anonymous guest accounts can be created here' using errcode='42501';
 end if;
 return new;
end $$;
create trigger runtime_inserts_guests_only before insert on recall_auth."user"
 for each row execute function recall_auth.runtime_inserts_guests_only();

-- Makes the current anonymous user a student. Never touches an existing member,
-- and refuses users that are not anonymous (invited people keep owner-set roles).
create function traps.join_as_guest() returns text
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare me uuid:=gate.actor(); r text;
begin
 if me is null then raise exception 'not signed in' using errcode='42501'; end if;
 select m.role into r from gate.members m where m.user_id=me;
 if r is not null then return r; end if;
 if not exists(select 1 from recall_auth."user" u where u.id=me and u."isAnonymous" and u."disabledAt" is null) then
  raise exception 'guest access is for anonymous visitors only' using errcode='42501';
 end if;
 insert into gate.members(user_id,role) values(me,'student');
 return 'student';
end $$;
revoke all on function traps.join_as_guest() from public;
grant execute on function traps.join_as_guest() to recall_web;
commit;
