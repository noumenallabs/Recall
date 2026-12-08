begin;

create schema traps;
revoke all on schema traps from public;

create table traps.concepts (
 concept_id text primary key check (concept_id ~ '^[A-Z]{3}-[a-z0-9-]{1,72}$'),
 subject text not null,
 title text not null check (length(title) between 1 and 80),
 aliases text[] not null default '{}',
 updated_at timestamptz not null default now()
);

create table traps.gt_logs (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references gate.members,
 platform text not null check (length(btrim(platform)) between 1 and 40),
 name text not null check (length(btrim(name)) between 1 and 80),
 taken_on date not null,
 next_gt_on date,
 answered int check (answered between 0 and 300),
 flagged int check (flagged between 0 and 300),
 check (flagged is null or answered is null or flagged <= answered),
 created_at timestamptz not null default now()
);

create table traps.entries (
 id uuid primary key default gen_random_uuid(),
 gt_id uuid not null references traps.gt_logs on delete cascade,
 student_id uuid not null references gate.members,
 concept_id text references traps.concepts,
 not_listed_subject text,
 question_no text check (length(question_no) <= 12),
 key_disputed boolean not null default false,
 created_at timestamptz not null default now(),
 check ((concept_id is null) <> (not_listed_subject is null))
);
create index entries_student_idx on traps.entries (student_id);

create table traps.student_concepts (
 student_id uuid references gate.members,
 concept_id text references traps.concepts,
 first_logged_at timestamptz not null default now(),
 times_logged int not null default 1,
 cleared_at timestamptz,
 primary key (student_id, concept_id)
);

create table traps.attempts (
 id bigint generated always as identity primary key,
 student_id uuid not null references gate.members,
 concept_id text not null references traps.concepts,
 item_id uuid not null references gate.items,
 chosen int not null check (chosen between 0 and 9),
 correct boolean not null,
 confidence text check (confidence in ('sure','unsure','guess')),
 mode text not null check (mode in ('practice','retest','hunt')),
 created_at timestamptz not null default clock_timestamp()
);
create index attempts_student_concept_idx on traps.attempts (student_id, concept_id);

create table traps.prefs (
 student_id uuid primary key references gate.members,
 exam text not null default 'neetpg' check (exam in ('neetpg','inicet')),
 show_marks boolean not null default false,
 reminder text check (reminder ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

revoke all on all tables in schema traps from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;
revoke all on all sequences in schema traps from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- Internal helpers: no grants. Each mirrors the study_api.published() conditions where it needs them.
create function traps.published_items() returns table(item_id uuid, kind text, concept_id text, body jsonb)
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
$$;

create function traps.studyable_concepts() returns setof text
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select p.concept_id
from traps.published_items() p
where p.concept_id is not null
group by p.concept_id
having bool_or(p.kind = 'note') and bool_or(p.kind = 'question')
$$;

create function traps.rate(p_traps int, p_answered int, p_flagged int) returns numeric
language sql immutable security definer set search_path=pg_catalog,gate,traps as $$
select case when p_answered is null or p_answered - coalesce(p_flagged, 0) <= 0 then null
 else round(p_traps * 100.0 / (p_answered - coalesce(p_flagged, 0)), 1) end
$$;

create function traps.gt_rate(p_gt uuid) returns numeric
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select traps.rate((select count(*)::int from traps.entries e where e.gt_id = g.id), g.answered, g.flagged)
from traps.gt_logs g
where g.id = p_gt
$$;

-- Held back: the latest non-hunt attempt was sure-correct and is under 7 days old.
create function traps.held_back(p_student uuid, p_concept text) returns boolean
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select coalesce((
 select a.correct and a.confidence = 'sure' and a.created_at > clock_timestamp() - interval '7 days'
 from traps.attempts a
 where a.student_id = p_student and a.concept_id = p_concept and a.mode <> 'hunt'
 order by a.created_at desc, a.id desc
 limit 1
), false)
$$;

create function traps.whoami() returns text
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select gate.role_of()
$$;

create function traps.upsert_concepts(p jsonb) returns int
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare n int;
begin
 if gate.role_of() is distinct from 'agent_service' then raise exception 'not permitted' using errcode='42501'; end if;
 if jsonb_typeof(p) is distinct from 'array' then raise exception 'concepts must be an array' using errcode='22023'; end if;
 if jsonb_array_length(p) > 5000 then raise exception 'too many concepts' using errcode='22023'; end if;
 insert into traps.concepts (concept_id, subject, title, aliases, updated_at)
 select e->>'conceptId', e->>'subject', e->>'title',
  array(select jsonb_array_elements_text(coalesce(e->'aliases', '[]'::jsonb))), now()
 from jsonb_array_elements(p) e
 on conflict (concept_id) do update set
  subject = excluded.subject,
  title = excluded.title,
  aliases = excluded.aliases,
  updated_at = excluded.updated_at;
 get diagnostics n = row_count;
 return n;
end;
$$;

create function traps.log_gt(p_platform text, p_name text, p_taken_on date, p_next date, p_answered int, p_flagged int) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_id uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_taken_on is null or p_taken_on > current_date + 1 or p_taken_on < current_date - 400 then
  raise exception 'taken_on out of range' using errcode='22023';
 end if;
 if length(btrim(coalesce(p_platform, ''))) not between 1 and 40 or length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
  raise exception 'platform or name invalid' using errcode='22023';
 end if;
 if p_flagged is not null and p_answered is not null and p_flagged > p_answered then
  raise exception 'flagged exceeds answered' using errcode='22023';
 end if;
 if (select count(*) from traps.gt_logs g where g.student_id = gate.actor() and g.created_at > clock_timestamp() - interval '1 day') >= 20 then
  raise exception 'too many GT logs today' using errcode='55000';
 end if;
 insert into traps.gt_logs (student_id, platform, name, taken_on, next_gt_on, answered, flagged)
 values (gate.actor(), btrim(p_platform), btrim(p_name), p_taken_on, p_next, p_answered, p_flagged)
 returning id into v_id;
 return v_id;
end;
$$;

create function traps.add_entry(p_gt uuid, p_concept text, p_not_listed_subject text, p_question_no text, p_key_disputed boolean) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_id uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if not exists (select 1 from traps.gt_logs g where g.id = p_gt and g.student_id = gate.actor()) then
  raise exception 'not permitted' using errcode='42501';
 end if;
 if (select count(*) from traps.entries e where e.gt_id = p_gt) >= 60 then
  raise exception 'too many entries for this GT' using errcode='55000';
 end if;
 if (p_concept is null) = (p_not_listed_subject is null) then
  raise exception 'give exactly one of concept or not-listed subject' using errcode='22023';
 end if;
 if p_not_listed_subject is not null and p_not_listed_subject <> all (array[
  'Anatomy','Physiology','Biochemistry','Pathology','Microbiology','Pharmacology','Forensic Medicine',
  'Community Medicine','ENT','Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology','Pediatrics',
  'Orthopaedics','Dermatology','Psychiatry','Anaesthesia','Radiology']) then
  raise exception 'unknown subject' using errcode='22023';
 end if;
 insert into traps.entries (gt_id, student_id, concept_id, not_listed_subject, question_no, key_disputed)
 values (p_gt, gate.actor(), p_concept, p_not_listed_subject, p_question_no, coalesce(p_key_disputed, false))
 returning id into v_id;
 if p_concept is not null then
  insert into traps.student_concepts (student_id, concept_id)
  values (gate.actor(), p_concept)
  on conflict (student_id, concept_id) do update set
   times_logged = traps.student_concepts.times_logged + 1,
   cleared_at = null;
 end if;
 return v_id;
end;
$$;

create function traps.remove_entry(p_entry uuid) returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_concept text;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select e.concept_id into v_concept
 from traps.entries e
 where e.id = p_entry and e.student_id = gate.actor();
 if not found then raise exception 'not permitted' using errcode='42501'; end if;
 delete from traps.entries where id = p_entry;
 if v_concept is not null then
  if (select count(*) from traps.entries e where e.student_id = gate.actor() and e.concept_id = v_concept) = 0 then
   delete from traps.student_concepts where student_id = gate.actor() and concept_id = v_concept;
  else
   update traps.student_concepts sc
   set times_logged = (select count(*)::int from traps.entries e where e.student_id = gate.actor() and e.concept_id = v_concept)
   where sc.student_id = gate.actor() and sc.concept_id = v_concept;
  end if;
 end if;
end;
$$;

create function traps.receipt(p_gt uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 g traps.gt_logs;
 v_traps int;
 v_not_listed int;
 v_disputed int;
 v_tomorrow int;
 v_by_subject jsonb;
 v_repeats jsonb;
 v_prev uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into g from traps.gt_logs where id = p_gt and student_id = gate.actor();
 if not found then raise exception 'not permitted' using errcode='42501'; end if;

 select count(*)::int,
  count(*) filter (where e.not_listed_subject is not null)::int,
  count(*) filter (where e.key_disputed)::int
 into v_traps, v_not_listed, v_disputed
 from traps.entries e
 where e.gt_id = g.id;

 select coalesce(jsonb_agg(jsonb_build_object('subject', s.subject, 'count', s.n) order by s.n desc, s.subject), '[]'::jsonb)
 into v_by_subject
 from (
  select coalesce(c.subject, e.not_listed_subject) as subject, count(*)::int as n
  from traps.entries e
  left join traps.concepts c on c.concept_id = e.concept_id
  where e.gt_id = g.id
  group by 1
 ) s;

 select coalesce(jsonb_agg(jsonb_build_object('conceptId', r.concept_id, 'title', r.title, 'timesLogged', r.times_logged)
  order by r.times_logged desc, r.title), '[]'::jsonb)
 into v_repeats
 from (
  select distinct sc.concept_id, c.title, sc.times_logged
  from traps.entries e
  join traps.student_concepts sc on sc.student_id = e.student_id and sc.concept_id = e.concept_id
  join traps.concepts c on c.concept_id = sc.concept_id
  where e.gt_id = g.id and sc.times_logged >= 2
 ) r;

 select p.id into v_prev
 from traps.gt_logs p
 where p.student_id = g.student_id and (p.taken_on, p.created_at) < (g.taken_on, g.created_at)
 order by p.taken_on desc, p.created_at desc
 limit 1;

 select least(count(*), 10)::int into v_tomorrow
 from traps.student_concepts sc
 where sc.student_id = g.student_id
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and exists (select 1 from traps.entries e where e.student_id = g.student_id and e.concept_id = sc.concept_id and not e.key_disputed);

 return jsonb_build_object(
  'gtId', g.id,
  'name', g.name,
  'platform', g.platform,
  'takenOn', g.taken_on,
  'traps', v_traps,
  'notListed', v_not_listed,
  'disputed', v_disputed,
  'bySubject', v_by_subject,
  'repeats', v_repeats,
  'rate', traps.rate(v_traps, g.answered, g.flagged),
  'previousRate', case when v_prev is null then null else traps.gt_rate(v_prev) end,
  'tomorrow', v_tomorrow);
end;
$$;

create function traps.overview() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_concepts jsonb; v_gts jsonb; v_prefs jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;

 select coalesce(jsonb_agg(jsonb_build_object(
   'conceptId', c.concept_id,
   'title', c.title,
   'subject', c.subject,
   'timesLogged', sc.times_logged,
   'firstLoggedAt', sc.first_logged_at,
   'clearedAt', sc.cleared_at,
   'studyable', c.concept_id in (select * from traps.studyable_concepts()),
   'sureCorrect', (select count(*)::int from traps.attempts a
     where a.student_id = sc.student_id and a.concept_id = sc.concept_id
       and a.mode <> 'hunt' and a.correct and a.confidence = 'sure')
  ) order by (sc.cleared_at is not null), sc.first_logged_at desc), '[]'::jsonb)
 into v_concepts
 from traps.student_concepts sc
 join traps.concepts c on c.concept_id = sc.concept_id
 where sc.student_id = gate.actor();

 select coalesce(jsonb_agg(jsonb_build_object(
   'gtId', x.id, 'name', x.name, 'takenOn', x.taken_on, 'traps', x.n_traps, 'rate', traps.gt_rate(x.id))
  order by x.taken_on desc, x.created_at desc), '[]'::jsonb)
 into v_gts
 from (
  select g.id, g.name, g.taken_on, g.created_at,
   (select count(*)::int from traps.entries e where e.gt_id = g.id) as n_traps
  from traps.gt_logs g
  where g.student_id = gate.actor()
  order by g.taken_on desc, g.created_at desc
  limit 50
 ) x;

 select coalesce((select jsonb_build_object('exam', p.exam, 'showMarks', p.show_marks, 'reminder', p.reminder)
  from traps.prefs p where p.student_id = gate.actor()),
  jsonb_build_object('exam', 'neetpg', 'showMarks', false, 'reminder', null))
 into v_prefs;

 return jsonb_build_object('concepts', v_concepts, 'gts', v_gts, 'prefs', v_prefs);
end;
$$;

create function traps.next_card() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_concept text;
 v_title text;
 v_subject text;
 v_card jsonb;
 v_item uuid;
 v_body jsonb;
 v_mode text;
 v_options jsonb;
 v_aged_sure boolean;
 v_ask boolean;
 v_remaining int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select count(*)::int into v_remaining
 from traps.student_concepts sc
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  -- A trap logged only as 'key looks wrong' waits for a clinician, not the queue.
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed);

 select sc.concept_id, c.title, c.subject
 into v_concept, v_title, v_subject
 from traps.student_concepts sc
 join traps.concepts c on c.concept_id = sc.concept_id
 where sc.student_id = v_student
  and sc.cleared_at is null
  and sc.concept_id in (select * from traps.studyable_concepts())
  and not traps.held_back(v_student, sc.concept_id)
  -- A trap logged only as 'key looks wrong' waits for a clinician, not the queue.
  and exists (select 1 from traps.entries e where e.student_id = v_student and e.concept_id = sc.concept_id and not e.key_disputed)
 order by (select max(a.created_at) from traps.attempts a
   where a.student_id = v_student and a.concept_id = sc.concept_id) asc nulls first,
  sc.first_logged_at,
  sc.concept_id
 limit 1;
 if not found then return null; end if;

 select n.body into v_card
 from traps.published_items() n
 where n.kind = 'note' and n.concept_id = v_concept
 order by n.item_id
 limit 1;

 v_aged_sure := exists (
  select 1 from traps.attempts a
  where a.student_id = v_student and a.concept_id = v_concept and a.mode <> 'hunt'
   and a.correct and a.confidence = 'sure'
   and a.created_at <= clock_timestamp() - interval '7 days');
 -- Confidence is asked on every card: clearance needs two sure-correct answers.
 v_ask := true;

 -- Retest pool: the two smallest hashes, only when the concept has at least 5 questions.
 with questions as (
  select q.item_id, q.body, md5(v_student::text || q.item_id::text) as h
  from traps.published_items() q
  where q.kind = 'question' and q.concept_id = v_concept
 ),
 ranked as (
  select qs.item_id, qs.body, qs.h, row_number() over (order by qs.h) as rn, count(*) over () as total
  from questions qs
 ),
 scored as (
  select r.item_id, r.body, r.h,
   (r.total >= 5 and r.rn <= 2) as is_retest,
   (select max(a.created_at) from traps.attempts a
     where a.student_id = v_student and a.item_id = r.item_id) as last_at
  from ranked r
 ),
 choice as (
  select s.item_id, s.body, s.h, s.last_at,
   case
    when not s.is_retest and s.last_at is null then 1
    when s.is_retest and s.last_at is null and v_aged_sure then 2
    when not s.is_retest then 3
   end as step
  from scored s
 )
 select c.item_id, c.body, case when c.step = 2 then 'retest' else 'practice' end
 into v_item, v_body, v_mode
 from choice c
 where c.step is not null
 order by c.step, c.last_at asc nulls first, c.h
 limit 1;

 select jsonb_agg(o.opt->'text' order by o.ord) into v_options
 from jsonb_array_elements(v_body->'options') with ordinality as o(opt, ord);

 return jsonb_build_object(
  'conceptId', v_concept,
  'title', v_title,
  'subject', v_subject,
  'card', jsonb_build_object('core', v_card->>'core', 'trap', v_card->>'trap'),
  'mode', v_mode,
  'itemId', v_item,
  'stem', v_body->>'stem',
  'options', v_options,
  'askConfidence', v_ask,
  'queueRemaining', v_remaining);
end;
$$;

create function traps.answer(p_item uuid, p_chosen int, p_confidence text, p_mode text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_body jsonb;
 v_concept text;
 v_correct boolean;
 v_cleared boolean;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select q.body, q.concept_id into v_body, v_concept
 from traps.published_items() q
 where q.item_id = p_item and q.kind = 'question';
 if not found then raise exception 'item not available' using errcode='55000'; end if;

 if p_mode is null or p_mode not in ('practice','retest','hunt') then
  raise exception 'invalid mode' using errcode='22023';
 end if;
 if p_confidence is not null and p_confidence not in ('sure','unsure','guess') then
  raise exception 'invalid confidence' using errcode='22023';
 end if;
 if p_confidence is null and p_mode <> 'hunt' then
  raise exception 'confidence required' using errcode='22023';
 end if;
 if p_chosen is null or p_chosen < 0 or p_chosen >= jsonb_array_length(v_body->'options') then
  raise exception 'choice out of range' using errcode='22023';
 end if;
 if (select count(*) from traps.attempts a where a.student_id = v_student and a.created_at > clock_timestamp() - interval '1 day') >= 600 then
  raise exception 'too many attempts today' using errcode='55000';
 end if;

 v_correct := p_chosen = (v_body->>'answerIndex')::int;
 insert into traps.attempts (student_id, concept_id, item_id, chosen, correct, confidence, mode)
 values (v_student, v_concept, p_item, p_chosen, v_correct, p_confidence, p_mode);

 -- Cleared: two sure-correct non-hunt answers on different items at least 7 days apart.
 if p_mode <> 'hunt'
  and exists (
   select 1 from traps.student_concepts sc
   where sc.student_id = v_student and sc.concept_id = v_concept and sc.cleared_at is null)
  and exists (
   select 1
   from traps.attempts a1
   join traps.attempts a2 on a2.student_id = a1.student_id and a2.concept_id = a1.concept_id
   where a1.student_id = v_student and a1.concept_id = v_concept
    and a1.mode <> 'hunt' and a1.correct and a1.confidence = 'sure'
    and a2.mode <> 'hunt' and a2.correct and a2.confidence = 'sure'
    and a2.item_id <> a1.item_id
    and a2.created_at >= a1.created_at + interval '7 days')
 then
  update traps.student_concepts
  set cleared_at = clock_timestamp()
  where student_id = v_student and concept_id = v_concept;
 end if;

 select sc.cleared_at is not null into v_cleared
 from traps.student_concepts sc
 where sc.student_id = v_student and sc.concept_id = v_concept;

 return jsonb_build_object(
  'correct', v_correct,
  'answerIndex', (v_body->>'answerIndex')::int,
  'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_body->'options') with ordinality as o(opt, ord)),
  'cleared', coalesce(v_cleared, false),
  'conceptId', v_concept);
end;
$$;

create function traps.hunt(p_subject text, p_limit int) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_limit is null or p_limit < 1 then raise exception 'invalid limit' using errcode='22023'; end if;

 return coalesce((
  select jsonb_agg(jsonb_build_object(
    'itemId', h.item_id, 'conceptId', h.concept_id, 'title', h.title, 'stem', h.stem, 'options', h.options)
   order by h.pick)
  from (
   select q.item_id, q.concept_id, q.body->>'title' as title, q.body->>'stem' as stem,
    (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(q.body->'options') with ordinality as o(opt, ord)) as options,
    md5(gate.actor()::text || q.item_id::text || current_date::text) as pick
   from traps.published_items() q
   join traps.concepts c on c.concept_id = q.concept_id
   where q.kind = 'question' and c.subject = p_subject
    and not exists (
     select 1 from traps.attempts a
     where a.student_id = gate.actor() and a.item_id = q.item_id
      and a.created_at > clock_timestamp() - interval '14 days')
   order by pick
   limit least(p_limit, 10)
  ) h
 ), '[]'::jsonb);
end;
$$;

create function traps.weakest_subject() returns text
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return (
  select c.subject
  from traps.student_concepts sc
  join traps.concepts c on c.concept_id = sc.concept_id
  where sc.student_id = gate.actor() and sc.cleared_at is null
  group by c.subject
  order by count(*) desc, c.subject
  limit 1);
end;
$$;

create function traps.set_prefs(p_exam text, p_show_marks boolean, p_reminder text) returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_exam is null or p_exam not in ('neetpg','inicet') or p_show_marks is null
  or (p_reminder is not null and p_reminder !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
  raise exception 'invalid preferences' using errcode='22023';
 end if;
 insert into traps.prefs (student_id, exam, show_marks, reminder)
 values (gate.actor(), p_exam, p_show_marks, p_reminder)
 on conflict (student_id) do update set
  exam = excluded.exam,
  show_marks = excluded.show_marks,
  reminder = excluded.reminder;
end;
$$;

create function traps.delete_my_data() returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 delete from traps.attempts where student_id = gate.actor();
 delete from traps.entries where student_id = gate.actor();
 delete from traps.gt_logs where student_id = gate.actor();
 delete from traps.student_concepts where student_id = gate.actor();
 delete from traps.prefs where student_id = gate.actor();
end;
$$;

create function traps.export_my_data() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return jsonb_build_object(
  'gtLogs', coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at) from traps.gt_logs g where g.student_id = gate.actor()), '[]'::jsonb),
  'entries', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from traps.entries e where e.student_id = gate.actor()), '[]'::jsonb),
  'studentConcepts', coalesce((select jsonb_agg(to_jsonb(sc)) from traps.student_concepts sc where sc.student_id = gate.actor()), '[]'::jsonb),
  'attempts', coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from traps.attempts a where a.student_id = gate.actor()), '[]'::jsonb),
  'prefs', coalesce((select to_jsonb(p) from traps.prefs p where p.student_id = gate.actor()), 'null'::jsonb));
end;
$$;

-- Functions are private until granted below.
revoke execute on function traps.published_items(), traps.studyable_concepts(), traps.rate(int,int,int),
 traps.gt_rate(uuid), traps.held_back(uuid,text), traps.whoami(), traps.upsert_concepts(jsonb),
 traps.log_gt(text,text,date,date,int,int), traps.add_entry(uuid,text,text,text,boolean), traps.remove_entry(uuid),
 traps.receipt(uuid), traps.overview(), traps.next_card(), traps.answer(uuid,int,text,text), traps.hunt(text,int),
 traps.weakest_subject(), traps.set_prefs(text,boolean,text), traps.delete_my_data(), traps.export_my_data()
 from public, authenticated, anon;

grant usage on schema traps to recall_web, recall_agent;

grant execute on function traps.whoami(), traps.log_gt(text,text,date,date,int,int),
 traps.add_entry(uuid,text,text,text,boolean), traps.remove_entry(uuid), traps.receipt(uuid),
 traps.overview(), traps.next_card(), traps.answer(uuid,int,text,text), traps.hunt(text,int),
 traps.weakest_subject(), traps.set_prefs(text,boolean,text), traps.delete_my_data(),
 traps.export_my_data()
 to recall_web;
grant execute on function traps.upsert_concepts(jsonb) to recall_agent;

commit;
