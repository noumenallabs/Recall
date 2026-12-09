begin;

-- AI reviewers: a member role whose reviews carry the model that produced them.
-- Human reviews keep model null. An AI reviewer is enabled only when the owner verifies it.
alter table gate.members drop constraint members_role_check;
alter table gate.members
 add constraint members_role_check check (role in ('student','reviewer','lead_reviewer','admin','agent_service','ai_reviewer')),
 add column model text,
 add constraint members_model_check check ((role = 'ai_reviewer') = (model is not null) and (model is null or btrim(model) <> ''));

alter table gate.reviews
 add column model text,
 add column ai_answer integer check (ai_answer is null or ai_answer >= 0);

-- Status follows two independent routes. Clinician: human approvals only, with the tier A rules.
-- AI: distinct verified models that approved (two for tiers B and C, three for tier A).
-- Any reject, human or AI, makes the version rejected. basis names the route that approved it, and is null unless status is 'approved'.
create or replace view gate.status as
select x.id, x.current_version_id,
 case when x.retired then 'retired'
  when x.quarantined then 'quarantined'
  when x.current_version_id is null then 'draft'
  when x.rejected then 'rejected'
  when x.clinician_ok or x.ai_ok then 'approved'
  else 'in_review' end as status,
 case when x.retired or x.quarantined or x.current_version_id is null or x.rejected then null
  when x.clinician_ok then 'clinician' when x.ai_ok then 'ai' end as basis
from (
 select i.id, i.current_version_id,
  i.retired_at is not null as retired,
  i.quarantined_at is not null as quarantined,
  coalesce(a.rejected,false) as rejected,
  coalesce(a.approved>=2 and (i.tier<>'A' or (a.subject_approved>=2 and a.lead_approved>=1)),false) as clinician_ok,
  coalesce(a.ai_models>=(case when i.tier='A' then 3 else 2 end),false) as ai_ok
 from gate.items i left join lateral (
  select count(*) filter(where decision='approve' and model is null) approved,
  count(*) filter(where decision='approve' and model is null and not lead_at_review) subject_approved,
  count(*) filter(where decision='approve' and model is null and lead_at_review) lead_approved,
  count(distinct model) filter(where decision='approve' and model is not null) ai_models,
  bool_or(decision='reject') rejected
  from gate.reviews where version_id=i.current_version_id
 ) a on true
) x;

create function study_api.submit_ai_review(p_version uuid,p_decision text,p_rationale text,p_answer integer) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare m gate.members; i gate.items; b jsonb; s text;
begin
 select * into m from gate.members where user_id=gate.actor() for share;
 if not found or m.role<>'ai_reviewer' or m.credential_verified_at is null then raise exception 'not permitted' using errcode='42501'; end if;
 if p_decision is null or p_decision not in ('approve','reject')
    or nullif(btrim(p_rationale),'') is null or length(p_rationale)>4000
 then raise exception 'decision or rationale invalid' using errcode='22023'; end if;
 select * into i from gate.items where current_version_id=p_version and quarantined_at is null and retired_at is null for update;
 if not found then raise exception 'stale or unavailable version' using errcode='55000'; end if;
 select status into s from gate.status where current_version_id=p_version;
 if s<>'in_review' then raise exception 'not accepting reviews' using errcode='55000'; end if;
 select v.body into b from gate.versions v where v.id=p_version;
 if i.kind='question' then
  if p_answer is null or p_answer<0 or p_answer>=coalesce(jsonb_array_length(b->'options'),0) then
   raise exception 'answer out of range' using errcode='22023'; end if;
  if p_decision='approve' and p_answer is distinct from (b->>'answerIndex')::int then
   raise exception 'AI approval must match the answer key' using errcode='22023'; end if;
 elsif p_answer is not null then
  raise exception 'notes take no answer' using errcode='22023';
 end if;
 insert into gate.reviews(version_id,reviewer_id,lead_at_review,decision,rationale,model,ai_answer)
  values(p_version,m.user_id,false,p_decision,btrim(p_rationale),m.model,p_answer);
end;
$$;
revoke execute on function study_api.submit_ai_review(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function study_api.submit_ai_review(uuid,text,text,integer) to recall_agent;

-- Verified admins may run the rights and release steps, as the verified lead may. Bodies are otherwise unchanged.
create or replace function study_api.attest_rights(p_version uuid,p_evidence text) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 if not exists(select 1 from gate.status where current_version_id=p_version and status='approved') then raise exception 'version not approved' using errcode='55000'; end if;
 insert into gate.rights_attestations(version_id,lead_id,evidence) values(p_version,gate.actor(),p_evidence);
end;
$$;

create or replace function study_api.quarantine(p_item uuid) returns void
language plpgsql security definer set search_path=pg_catalog,gate as $$
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
 update gate.items set quarantined_at=clock_timestamp() where id=p_item and quarantined_at is null;
end;
$$;

create or replace function study_api.release(p_versions uuid[]) returns uuid
language plpgsql security definer set search_path=pg_catalog,gate as $$
declare r uuid; found_count integer;
begin
 if not exists(select 1 from gate.members where user_id=gate.actor() and role in ('lead_reviewer','admin') and credential_verified_at is not null) then raise exception 'not permitted' using errcode='42501'; end if;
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

-- The ops status report reads readiness as the lead or an admin. Counts only; no bodies.
create or replace function study_api.can_view_readiness() returns boolean
 language sql stable security definer set search_path=pg_catalog,gate as $$
SELECT EXISTS(SELECT 1 FROM gate.members m JOIN recall_auth."user" u ON u.id=m.user_id
  WHERE m.user_id=gate.actor() AND m.role in ('lead_reviewer','admin') AND m.credential_verified_at IS NOT NULL AND u."disabledAt" IS NULL)
$$;

-- Each question reports the basis that approved it, so the client can say how it was reviewed.
create or replace function traps.next_card() returns jsonb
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
  'reviewBasis', (select s.basis from gate.status s where s.id = v_item),
  'queueRemaining', v_remaining);
end;
$$;

-- Each returned question reports its reviewBasis, as next_card does.
create or replace function traps.hunt(p_subject text, p_limit int) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_limit is null or p_limit < 1 then raise exception 'invalid limit' using errcode='22023'; end if;

 return coalesce((
  select jsonb_agg(jsonb_build_object(
    'itemId', h.item_id, 'conceptId', h.concept_id, 'title', h.title, 'stem', h.stem, 'options', h.options,
    'reviewBasis', h.basis)
   order by h.pick)
  from (
   select q.item_id, q.concept_id, q.body->>'title' as title, q.body->>'stem' as stem,
    (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(q.body->'options') with ordinality as o(opt, ord)) as options,
    (select s.basis from gate.status s where s.id = q.item_id) as basis,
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

commit;
