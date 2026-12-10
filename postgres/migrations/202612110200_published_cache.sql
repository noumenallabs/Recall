-- Speed: keep the released-question list in a table instead of recomputing it on every request.
--
-- traps.published_items() used to evaluate the whole release gate (gate.status over every item and
-- review) each time it was called. It was security definer with a search_path, so Postgres could not
-- inline it, and even "is this one item released?" built all ~7,600 rows: about 235 ms per call.
-- traps.answer() paid that once per click, traps.daily() and traps.home() several times.
--
-- Now:
--  * traps.published holds exactly what the old query returned.
--  * traps.compute_published(ids) is the old query, unchanged, optionally limited to some items.
--  * Triggers on every table the gate reads keep traps.published in step inside the same
--    transaction as the change, so a quarantine, retirement, rejection or disabled reviewer takes
--    effect as soon as it commits, exactly as before. Per-item tables refresh only the items they
--    touch; global inputs (release, AI policy, models, AI reviewer accounts) rebuild the whole list.
--  * traps.published_items() keeps its name and columns but is now a plain SQL function over the
--    table, so Postgres inlines it and a filter on item_id uses the primary key.
--  * traps.published_drift() compares the table with a fresh computation (0 = in step), for tests
--    and ops checks.
begin;

create table traps.published (
 item_id uuid primary key,
 kind text not null,
 concept_id text,
 body jsonb not null
);
create index published_kind_concept_idx on traps.published (kind, concept_id);
revoke all on traps.published from public;

-- The original release-gate query. p_ids null = every item.
create function traps.compute_published(p_ids uuid[])
returns table(item_id uuid, kind text, concept_id text, body jsonb)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select i.id, i.kind, v.body->>'conceptId', v.body
from gate.active_release a
join gate.release_items ri on ri.release_id = a.release_id
join gate.items i on i.id = ri.item_id and i.current_version_id = ri.version_id
join gate.versions v on v.id = ri.version_id
join gate.status s on s.id = i.id
where i.purpose = 'normal'
  and v.body->>'slot' is distinct from 'transfer-proposal'
  and s.status = 'approved'
  and exists (select 1 from gate.rights_attestations ra where ra.version_id = v.id)
  and (p_ids is null or i.id = any(p_ids))
$$;

-- Brings traps.published in step for some items (or all, with null). Serialised so two writers
-- never interleave a delete and an insert for the same item.
create function traps.refresh_published(p_ids uuid[])
returns void language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if p_ids is not null and cardinality(p_ids) = 0 then return; end if;
 perform pg_advisory_xact_lock(hashtext('traps.published'));
 if p_ids is null then
  delete from traps.published p where not exists (select 1 from traps.compute_published(null) c where c.item_id = p.item_id);
  insert into traps.published select * from traps.compute_published(null)
   on conflict (item_id) do update set kind = excluded.kind, concept_id = excluded.concept_id, body = excluded.body
   where (traps.published.kind, traps.published.concept_id, traps.published.body) is distinct from (excluded.kind, excluded.concept_id, excluded.body);
 else
  delete from traps.published p where p.item_id = any(p_ids)
   and not exists (select 1 from traps.compute_published(p_ids) c where c.item_id = p.item_id);
  insert into traps.published select * from traps.compute_published(p_ids)
   on conflict (item_id) do update set kind = excluded.kind, concept_id = excluded.concept_id, body = excluded.body;
 end if;
end $$;

-- Trigger bodies. Transition tables give the rows a statement touched.
create function traps.tg_published_all() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin perform traps.refresh_published(null); return null; end $$;

create function traps.tg_published_items() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare ids uuid[];
begin
 if tg_op = 'DELETE' then select array_agg(distinct id) into ids from old_rows;
 elsif tg_op = 'INSERT' then select array_agg(distinct id) into ids from new_rows;
 else select array_agg(distinct id) into ids from (select id from old_rows union select id from new_rows) x; end if;
 perform traps.refresh_published(coalesce(ids, '{}'));
 return null;
end $$;

-- Rows keyed by version_id (reviews, rights): refresh the items whose current version it is.
create function traps.tg_published_versions() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare ids uuid[];
begin
 if tg_op = 'DELETE' then
  select array_agg(distinct i.id) into ids from gate.items i where i.current_version_id in (select version_id from old_rows);
 elsif tg_op = 'INSERT' then
  select array_agg(distinct i.id) into ids from gate.items i where i.current_version_id in (select version_id from new_rows);
 else
  select array_agg(distinct i.id) into ids from gate.items i
   where i.current_version_id in (select version_id from old_rows union select version_id from new_rows);
 end if;
 perform traps.refresh_published(coalesce(ids, '{}'));
 return null;
end $$;

-- gate.versions rows are keyed by id.
create function traps.tg_published_version_rows() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare ids uuid[];
begin
 if tg_op = 'DELETE' then
  select array_agg(distinct i.id) into ids from gate.items i where i.current_version_id in (select id from old_rows);
 elsif tg_op = 'INSERT' then
  select array_agg(distinct i.id) into ids from gate.items i where i.current_version_id in (select id from new_rows);
 else
  select array_agg(distinct i.id) into ids from gate.items i
   where i.current_version_id in (select id from old_rows union select id from new_rows);
 end if;
 perform traps.refresh_published(coalesce(ids, '{}'));
 return null;
end $$;

-- gate.release_items rows are keyed by item_id.
create function traps.tg_published_release_items() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare ids uuid[];
begin
 if tg_op = 'DELETE' then select array_agg(distinct item_id) into ids from old_rows;
 elsif tg_op = 'INSERT' then select array_agg(distinct item_id) into ids from new_rows;
 else select array_agg(distinct item_id) into ids from (select item_id from old_rows union select item_id from new_rows) x; end if;
 perform traps.refresh_published(coalesce(ids, '{}'));
 return null;
end $$;

-- Per-item inputs.
create trigger published_items_ins after insert on gate.items referencing new table as new_rows
 for each statement execute function traps.tg_published_items();
create trigger published_items_upd after update on gate.items referencing old table as old_rows new table as new_rows
 for each statement execute function traps.tg_published_items();
create trigger published_items_del after delete on gate.items referencing old table as old_rows
 for each statement execute function traps.tg_published_items();

create trigger published_reviews_ins after insert on gate.reviews referencing new table as new_rows
 for each statement execute function traps.tg_published_versions();
create trigger published_reviews_upd after update on gate.reviews referencing old table as old_rows new table as new_rows
 for each statement execute function traps.tg_published_versions();
create trigger published_reviews_del after delete on gate.reviews referencing old table as old_rows
 for each statement execute function traps.tg_published_versions();

create trigger published_rights_ins after insert on gate.rights_attestations referencing new table as new_rows
 for each statement execute function traps.tg_published_versions();
create trigger published_rights_upd after update on gate.rights_attestations referencing old table as old_rows new table as new_rows
 for each statement execute function traps.tg_published_versions();
create trigger published_rights_del after delete on gate.rights_attestations referencing old table as old_rows
 for each statement execute function traps.tg_published_versions();

create trigger published_versions_upd after update on gate.versions referencing old table as old_rows new table as new_rows
 for each statement execute function traps.tg_published_version_rows();
create trigger published_versions_del after delete on gate.versions referencing old table as old_rows
 for each statement execute function traps.tg_published_version_rows();

create trigger published_release_items_ins after insert on gate.release_items referencing new table as new_rows
 for each statement execute function traps.tg_published_release_items();
create trigger published_release_items_upd after update on gate.release_items referencing old table as old_rows new table as new_rows
 for each statement execute function traps.tg_published_release_items();
create trigger published_release_items_del after delete on gate.release_items referencing old table as old_rows
 for each statement execute function traps.tg_published_release_items();

-- Global inputs: rebuild everything. These change rarely.
create trigger published_active_release after insert or update or delete or truncate on gate.active_release
 for each statement execute function traps.tg_published_all();
create trigger published_ai_policy after insert or update or delete or truncate on gate.ai_policy
 for each statement execute function traps.tg_published_all();
create trigger published_ai_models after insert or update or delete or truncate on gate.ai_models
 for each statement execute function traps.tg_published_all();
create trigger published_truncate after truncate on gate.items
 for each statement execute function traps.tg_published_all();
create trigger published_truncate after truncate on gate.reviews
 for each statement execute function traps.tg_published_all();
create trigger published_truncate after truncate on gate.release_items
 for each statement execute function traps.tg_published_all();
create trigger published_truncate after truncate on gate.rights_attestations
 for each statement execute function traps.tg_published_all();

-- Reviewer accounts only matter when an AI reviewer is involved. Guests join as students (and get
-- an auth account) all the time, so those rows must not trigger a rebuild.
create function traps.tg_published_all_row() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin perform traps.refresh_published(null); return null; end $$;

create trigger published_members_ins after insert on gate.members
 for each row when (new.role = 'ai_reviewer') execute function traps.tg_published_all_row();
create trigger published_members_upd after update on gate.members
 for each row when (old.role = 'ai_reviewer' or new.role = 'ai_reviewer') execute function traps.tg_published_all_row();
create trigger published_members_del after delete on gate.members
 for each row when (old.role = 'ai_reviewer') execute function traps.tg_published_all_row();
create trigger published_members_truncate after truncate on gate.members
 for each statement execute function traps.tg_published_all();

create trigger published_user_ins after insert on recall_auth."user"
 for each row when (new."disabledAt" is not null) execute function traps.tg_published_all_row();
create trigger published_user_upd after update on recall_auth."user"
 for each row when (old."disabledAt" is distinct from new."disabledAt" or old.id is distinct from new.id)
 execute function traps.tg_published_all_row();
create trigger published_user_del after delete on recall_auth."user"
 for each row when (old."disabledAt" is null) execute function traps.tg_published_all_row();

-- Fill it once.
select traps.refresh_published(null);

-- Same name and columns as before. Plain SQL, no SET and not security definer, so it is inlined
-- into its callers (all security definer functions that own the table) and filters reach the index.
create or replace function traps.published_items() returns table(item_id uuid, kind text, concept_id text, body jsonb)
language sql stable as $$
select p.item_id, p.kind, p.concept_id, p.body from traps.published p
$$;

-- 0 when traps.published matches a fresh computation of the release gate.
create function traps.published_drift() returns bigint
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select count(*) from (
 (select item_id, kind, concept_id, body from traps.published
  except select * from traps.compute_published(null))
 union all
 (select * from traps.compute_published(null)
  except select item_id, kind, concept_id, body from traps.published)
) d
$$;

revoke execute on function traps.compute_published(uuid[]), traps.refresh_published(uuid[]), traps.published_items(),
 traps.published_drift(), traps.tg_published_all(), traps.tg_published_all_row(), traps.tg_published_items(),
 traps.tg_published_versions(), traps.tg_published_version_rows(), traps.tg_published_release_items()
 from public;

-- traps.daily(): same picks and order as before, but the sort carries ids, not question bodies
-- (it spilled ~7,600 JSON bodies to disk on every call).
create or replace function traps.daily() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_done int; v_left int; v_items jsonb; v_due int; v_new int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select count(*)::int into v_done from traps.attempts a
 where a.student_id = v_student and a.mode = 'daily'
  and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today();
 -- No daily cap: each call serves the next set of up to daily_size questions not answered today.
 v_left := traps.daily_size();

 with pub as (
  select p.item_id, p.concept_id from traps.published_items() p
  join traps.concepts c on c.concept_id = p.concept_id
  where p.kind = 'question'
 ),
 answered_today as (
  select distinct a.item_id from traps.attempts a
  where a.student_id = v_student and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()
 ),
 due as (
  select p.item_id, p.concept_id, 0 as bucket, s.due_on::text as k1, 0 as k2, md5(v_student::text || p.item_id::text) as k3
  from traps.item_schedule s join pub p on p.item_id = s.item_id
  where s.student_id = v_student and s.due_on <= traps.today()
   and s.item_id not in (select item_id from answered_today)
 ),
 subject_rank as (
  select c.subject,
   row_number() over (order by
    coalesce(avg(case when a.correct then 1.0 else 0.0 end), 0.5),
    count(a.id), c.subject) as r
  from traps.concepts c
  left join traps.attempts a on a.student_id = v_student and a.concept_id = c.concept_id
  group by c.subject
 ),
 fresh as (
  select t.item_id, t.concept_id, 1 as bucket, t.k1,
   row_number() over (partition by t.k1, t.subject order by t.k3)::int * 100 + t.r::int as k2,
   t.k3
  from (
  select p.item_id, p.concept_id, c.subject, sr.r,
   case when exists (select 1 from traps.student_concepts sc
     where sc.student_id = v_student and sc.concept_id = p.concept_id and sc.cleared_at is null) then '0' else '1' end as k1,
   md5(v_student::text || p.item_id::text) as k3
  from pub p
  join traps.concepts c on c.concept_id = p.concept_id
  join subject_rank sr on sr.subject = c.subject
  where not exists (select 1 from traps.item_schedule s where s.student_id = v_student and s.item_id = p.item_id)
   and not exists (select 1 from traps.attempts a where a.student_id = v_student and a.item_id = p.item_id)
  ) t
 ),
 pick as (
  select * from (select * from due union all select * from fresh) x
  order by bucket, k1, k2, k3
  limit v_left
 )
 -- Bodies are fetched only for the questions picked, not carried through the sort.
 select coalesce(jsonb_agg(traps.question_view(k.item_id, k.concept_id, p.body) order by k.bucket, k.k1, k.k2, k.k3), '[]'::jsonb),
  count(*) filter (where k.bucket = 0)::int, count(*) filter (where k.bucket = 1)::int
 into v_items, v_due, v_new
 from pick k join traps.published p on p.item_id = k.item_id;

 return jsonb_build_object('items', v_items, 'due', v_due, 'fresh', v_new,
  'doneToday', v_done, 'size', traps.daily_size());
end;
$$;

commit;
