begin;

-- Missing Pieces Phase 3 & Phase 4 (docs/MISSING-PIECES-SPEC.md §6, §7)
-- Phase 3 (reviewed content gates, ZERO unreviewed content shipped):
--   1. findings character ranges validated on gate.versions insert & returned ONLY post-grade in traps.answer
--   2. contrast reviewed note type in gate.items + student RPCs (contrast_card_for_concept, contrast_set, list_released_contrasts)
-- Phase 4 (server-graded timed mock):
--   3. traps.mock_sessions + traps.mock_answers (revoke all)
--   4. traps.start_mock (key-free), traps.save_mock_answer, traps.submit_mock (server-graded), traps.mock_result, traps.recent_mocks

-- 1. Phase 3: findings validation at gate.versions insert (§6.1)
create or replace function gate.validate_findings_trigger() returns trigger
language plpgsql set search_path=pg_catalog,gate as $$
declare
 v_stem text;
 v_len int;
 v_elem jsonb;
 v_start int;
 v_end int;
begin
 if new.body ? 'findings' and new.body->'findings' is not null then
  if jsonb_typeof(new.body->'findings') <> 'array' then
   raise exception 'findings must be an array' using errcode='22023';
  end if;
  v_stem := coalesce(new.body->>'stem', '');
  v_len := char_length(v_stem);
  for v_elem in select value from jsonb_array_elements(new.body->'findings') loop
   if jsonb_typeof(v_elem) <> 'object'
      or jsonb_typeof(v_elem->'start') <> 'number'
      or jsonb_typeof(v_elem->'end') <> 'number' then
    raise exception 'invalid finding range' using errcode='22023';
   end if;
   v_start := (v_elem->>'start')::int;
   v_end := (v_elem->>'end')::int;
   if v_start < 0 or v_end <= v_start or v_end > v_len then
    raise exception 'finding range out of bounds' using errcode='22023';
   end if;
  end loop;
 end if;
 return new;
end;
$$;

drop trigger if exists versions_validate_findings on gate.versions;
create trigger versions_validate_findings
 before insert on gate.versions
 for each row execute function gate.validate_findings_trigger();

create or replace function traps.version_findings(p_version uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select case
  when jsonb_typeof(v.body->'findings') = 'array' then v.body->'findings'
  else '[]'::jsonb
 end
 from gate.versions v
 where v.id = p_version
$$;

-- Update traps.answer to return both optionShares (Phase 2, >=50 floor) and findings (Phase 3, post-grade only).
create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid; v_pub traps.published; v_attempt traps.attempts; v_diag traps.diagnostics;
 v_choices int[]; v_key int[]; v_correct boolean; v_cleared boolean; v_due date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);
 if p_version is null then raise exception 'question version required' using errcode='55000'; end if;
 select * into v_pub from traps.published p where p.item_id=p_item and p.kind='question' for share;
 if not found then raise exception 'item not available' using errcode='55000'; end if;
 if v_pub.version_id<>p_version then raise exception 'question version changed' using errcode='55000'; end if;

 if p_mode is null or p_mode not in ('practice','retest','hunt','daily','diagnostic','recheck') then
  raise exception 'invalid mode' using errcode='22023';
 end if;
 if (p_confidence is null and p_mode<>'hunt') or (p_confidence is not null and p_confidence not in ('sure','unsure','guess')) then
  raise exception 'invalid confidence' using errcode='22023';
 end if;
 v_key:=traps.question_answer_indices(v_pub.body);
 if v_key is null then raise exception 'item not available' using errcode='55000'; end if;
 if coalesce(cardinality(p_choices),0) not between 1 and 12
    or (traps.question_selection_kind(v_pub.body)='single' and cardinality(p_choices)<>1)
    or exists(select 1 from unnest(p_choices) c(i) where i is null or i<0 or i>=jsonb_array_length(v_pub.body->'options'))
    or (select count(distinct i) from unnest(p_choices) c(i))<>cardinality(p_choices) then
  raise exception 'invalid choices' using errcode='22023';
 end if;
 select array_agg(i order by i) into v_choices from unnest(p_choices) c(i);

 if p_key is not null then
  select * into v_attempt from traps.attempts a where a.student_id=v_student and a.request_key=p_key;
  if v_attempt.id is not null and (v_attempt.item_id is distinct from p_item or v_attempt.version_id is distinct from p_version
     or v_attempt.choice_indices is distinct from v_choices or v_attempt.confidence is distinct from p_confidence
     or v_attempt.mode is distinct from p_mode) then
   raise exception 'request key reused' using errcode='22023';
  end if;
 end if;

 if v_attempt.id is null then
  if p_mode in ('diagnostic','recheck') then
   select * into v_diag from traps.diagnostics d where d.student_id=v_student
    and d.kind=case p_mode when 'diagnostic' then 'baseline' else 'recheck' end and p_item=any(d.item_ids)
   for update;
   if v_diag.id is null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
   select * into v_attempt from traps.attempts a where a.student_id=v_student and a.item_id=p_item
    and a.mode=p_mode and a.created_at>=v_diag.started_at
    order by a.created_at,a.id limit 1;
   if v_attempt.id is null then
    if v_diag.finished_at is not null then raise exception 'not part of an open diagnostic' using errcode='55000'; end if;
    if v_diag.version_ids[array_position(v_diag.item_ids,p_item)] is distinct from p_version then
     raise exception 'question version changed' using errcode='55000';
    end if;
   end if;
  elsif p_mode='daily' then
   select * into v_attempt from traps.attempts a where a.student_id=v_student and a.item_id=p_item
    and a.mode='daily' and (a.created_at at time zone 'Asia/Kolkata')::date=traps.today()
    order by a.created_at,a.id limit 1;
  end if;
 end if;

 if v_attempt.id is not null then
  if v_attempt.version_id is distinct from p_version or v_attempt.choice_indices is distinct from v_choices
     or v_attempt.confidence is distinct from p_confidence then
   raise exception 'answer already saved' using errcode='55000';
  end if;
  v_correct:=v_attempt.correct; v_due:=v_attempt.result_due_on; v_cleared:=v_attempt.result_cleared;
 else
  if (select count(*) from traps.attempts a where a.student_id=v_student
      and a.created_at>clock_timestamp()-interval '1 day')>=3000 then
   raise exception 'too many attempts today' using errcode='55000';
  end if;
  v_correct:=v_choices=v_key;
  insert into traps.attempts(student_id,concept_id,item_id,version_id,chosen,choice_indices,correct,confidence,mode,request_key,result_cleared)
   values(v_student,v_pub.concept_id,p_item,p_version,v_choices[1],v_choices,v_correct,p_confidence,p_mode,p_key,false)
   returning * into v_attempt;
  perform traps.reschedule(v_student,p_item,v_pub.concept_id,v_correct,p_confidence);
  select s.due_on into v_due from traps.item_schedule s where s.student_id=v_student and s.item_id=p_item;

  if v_diag.id is not null then perform traps.finish_diagnostic_if_exhausted(v_diag); end if;

  if p_mode<>'hunt' and v_correct and p_confidence='sure'
   and exists(select 1 from traps.student_concepts sc where sc.student_id=v_student and sc.concept_id=v_pub.concept_id and sc.cleared_at is null)
   and exists(
    select 1 from traps.attempts a1
    where a1.student_id=v_student and a1.concept_id=v_pub.concept_id
     and a1.mode<>'hunt' and a1.correct and a1.confidence='sure' and a1.item_id<>p_item
     and a1.created_at<=v_attempt.created_at-interval '7 days'
     and a1.created_at>=coalesce((select max(e.created_at) from traps.entries e
       where e.student_id=v_student and e.concept_id=v_pub.concept_id),'-infinity'::timestamptz)
   ) then
   update traps.student_concepts set cleared_at=clock_timestamp() where student_id=v_student and concept_id=v_pub.concept_id;
  end if;
  select coalesce((select sc.cleared_at is not null from traps.student_concepts sc
     where sc.student_id=v_student and sc.concept_id=v_pub.concept_id),false) into v_cleared;
  update traps.attempts set result_due_on=v_due,result_cleared=v_cleared where id=v_attempt.id;
 end if;

 return jsonb_build_object(
  'versionId',p_version,'correct',v_correct,'answerIndex',case when cardinality(v_key)=1 then v_key[1] end,
  'answerIndices',v_key,'dueOn',v_due,'cleared',v_cleared,'conceptId',v_pub.concept_id,
  'options',(select jsonb_agg(jsonb_build_object('text',o.opt->>'text','rationale',o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_pub.body->'options') with ordinality as o(opt,ord)),
  'sources',coalesce((select jsonb_agg(jsonb_build_object('label',s.a->>'label','url',s.a->>'url') order by s.ord)
   from (
    select a,ord from jsonb_array_elements(
      case when jsonb_typeof(v_pub.body->'anchors')='array' then v_pub.body->'anchors' else '[]'::jsonb end
    ) with ordinality x(a,ord)
    where jsonb_typeof(a->'url')='string' and a->>'url' like 'https://%' order by ord limit 8
   ) s),'[]'::jsonb),
  'optionShares', traps.version_option_shares(p_version),
  'findings', traps.version_findings(p_version)
 );
end
$$;

-- 2. Phase 3: Look-alike contrast cards through the existing review gate (§6.2)
alter table gate.items drop constraint if exists items_kind_check;
alter table gate.items add constraint items_kind_check check (kind in ('note','question','contrast'));

create or replace function traps.list_released_contrasts() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'cardId', i.id,
   'versionId', v.id,
   'conceptA', v.body->>'conceptA',
   'conceptB', v.body->>'conceptB',
   'titleA', coalesce(ca.title, v.body->>'titleA', v.body->>'conceptA'),
   'titleB', coalesce(cb.title, v.body->>'titleB', v.body->>'conceptB'),
   'subject', coalesce(ca.subject, cb.subject, v.body->>'subject'),
   'rows', coalesce(v.body->'rows', '[]'::jsonb),
   'tell', v.body->>'tell',
   'sources', coalesce(v.body->'sources', '[]'::jsonb),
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

create or replace function traps.contrast_card_for_concept(p_concept text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_concept is null or btrim(p_concept) = '' then return null; end if;
 return (
  select elem from jsonb_array_elements(traps.list_released_contrasts()) elem
  where elem->>'conceptA' = p_concept or elem->>'conceptB' = p_concept
  limit 1
 );
end;
$$;

create or replace function traps.contrast_set(p_card_id uuid, p_limit int default 5) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_card jsonb;
 v_a text;
 v_b text;
 v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_limit := least(greatest(coalesce(p_limit, 5), 1), 10);
 select elem into v_card
 from jsonb_array_elements(traps.list_released_contrasts()) elem
 where (elem->>'cardId')::uuid = p_card_id
 limit 1;
 if v_card is null then return '[]'::jsonb; end if;
 v_a := v_card->>'conceptA';
 v_b := v_card->>'conceptB';
 return coalesce((
  select jsonb_agg(traps.question_view(q.item_id, q.concept_id, q.body) order by q.pick)
  from (
   select p.item_id, p.concept_id, p.body, random() as pick
   from traps.published p
   where p.kind = 'question' and p.concept_id in (v_a, v_b)
   order by pick
   limit v_limit
  ) q
 ), '[]'::jsonb);
end;
$$;

-- 3. Phase 4: Server-graded timed mock (§7.1, §7.2)
create table traps.mock_sessions (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references gate.members(user_id),
 profile_id text not null check (profile_id in ('neet-pg','ini-cet')),
 started_at timestamptz not null default clock_timestamp(),
 deadline_at timestamptz not null,
 submitted_at timestamptz,
 item_ids uuid[] not null,
 version_ids uuid[] not null,
 sections jsonb not null default '[]'::jsonb,
 result jsonb
);
create index mock_sessions_student_idx on traps.mock_sessions (student_id, started_at desc);

create table traps.mock_answers (
 session_id uuid not null references traps.mock_sessions(id) on delete cascade,
 item_index int not null check (item_index >= 0),
 item_id uuid not null,
 version_id uuid not null,
 selected_indices int[] not null default '{}',
 confidence text check (confidence is null or confidence in ('sure','unsure','guess')),
 marked boolean not null default false,
 visited boolean not null default false,
 updated_at timestamptz not null default clock_timestamp(),
 primary key (session_id, item_index)
);

revoke all on traps.mock_sessions, traps.mock_answers
 from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

create or replace function traps.start_mock(p_profile text default 'neet-pg') returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_target_total int;
 v_section_count int;
 v_sec_duration_min int;
 v_ids uuid[];
 v_versions uuid[];
 v_total int;
 v_sections jsonb := '[]'::jsonb;
 v_s int;
 v_base int;
 v_rem int;
 v_cursor int := 0;
 v_cnt int;
 v_total_duration_min numeric := 0;
 v_items jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);

 -- Resume an active unsubmitted session for this profile if still before deadline.
 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.profile_id = p_profile
   and ms.submitted_at is null and ms.deadline_at > clock_timestamp()
 order by ms.started_at desc
 limit 1;

 if v_session.id is null then
  if p_profile = 'neet-pg' then
   v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
  else
   v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
  end if;

  select array_agg(x.item_id order by x.round, x.h, x.item_id),
         array_agg(x.version_id order by x.round, x.h, x.item_id)
  into v_ids, v_versions
  from (
   select p.item_id, p.version_id,
    md5(v_student::text || p.item_id::text || clock_timestamp()::text) as h,
    row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text || clock_timestamp()::text), p.item_id) as round
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
   order by round, h, p.item_id
   limit v_target_total
  ) x;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no reviewed questions yet' using errcode='55000';
  end if;

  v_total := cardinality(v_ids);
  v_section_count := least(v_section_count, v_total);
  v_base := v_total / v_section_count;
  v_rem := v_total % v_section_count;

  for v_s in 0..(v_section_count - 1) loop
   v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
   v_total_duration_min := v_total_duration_min + greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min));
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', v_s,
    'label', 'Section ' || (v_s + 1),
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt
   ));
   v_cursor := v_cursor + v_cnt;
  end loop;

  insert into traps.mock_sessions(student_id, profile_id, deadline_at, item_ids, version_ids, sections)
  values (v_student, p_profile, clock_timestamp() + make_interval(mins => greatest(5, v_total_duration_min::int)), v_ids, v_versions, v_sections)
  returning * into v_session;
 end if;

 -- Key-free items with any saved mock_answers state merged.
 select coalesce(jsonb_agg(
  jsonb_build_object(
   'itemIndex', (u.ord - 1)::int,
   'itemId', u.item_id,
   'versionId', u.version_id,
   'subject', c.subject,
   'selectionKind', traps.question_selection_kind(v.body),
   'stem', v.body->>'stem',
   'options', (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(v.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', coalesce(ma.selected_indices, '{}'::int[]),
   'confidence', ma.confidence,
   'marked', coalesce(ma.marked, false),
   'visited', coalesce(ma.visited, u.ord = 1)
  ) order by u.ord
 ), '[]'::jsonb)
 into v_items
 from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
 join gate.versions v on v.id = u.version_id
 left join traps.concepts c on c.concept_id = v.body->>'conceptId'
 left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int;

 return jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'startedAt', v_session.started_at,
  'deadlineAt', v_session.deadline_at,
  'serverNow', clock_timestamp(),
  'totalItems', cardinality(v_session.item_ids),
  'sections', v_session.sections,
  'items', v_items
 );
end;
$$;

create or replace function traps.save_mock_answer(
 p_session_id uuid,
 p_item_index int,
 p_selected_indices int[],
 p_confidence text,
 p_marked boolean default false,
 p_visited boolean default true
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_item_id uuid;
 v_version_id uuid;
 v_choices int[];
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
 if clock_timestamp() > v_session.deadline_at + interval '60 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;
 if p_item_index is null or p_item_index < 0 or p_item_index >= cardinality(v_session.item_ids) then
  raise exception 'item index out of range' using errcode='22023';
 end if;
 if p_confidence is not null and p_confidence not in ('sure','unsure','guess') then
  raise exception 'invalid confidence' using errcode='22023';
 end if;

 v_item_id := v_session.item_ids[p_item_index + 1];
 v_version_id := v_session.version_ids[p_item_index + 1];
 select coalesce(array_agg(distinct i order by i), '{}'::int[]) into v_choices
 from unnest(coalesce(p_selected_indices, '{}'::int[])) c(i) where i is not null and i >= 0 and i < 12;

 insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, confidence, marked, visited, updated_at)
 values (v_session.id, p_item_index, v_item_id, v_version_id, v_choices, p_confidence, coalesce(p_marked, false), coalesce(p_visited, true), clock_timestamp())
 on conflict (session_id, item_index) do update set
  selected_indices = excluded.selected_indices,
  confidence = excluded.confidence,
  marked = excluded.marked,
  visited = excluded.visited,
  updated_at = excluded.updated_at;

 return jsonb_build_object('ok', true, 'savedAt', clock_timestamp());
end;
$$;

create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
 v_break_even numeric;
 v_result jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0;
 end if;

 with graded as (
  select
   (u.ord - 1)::int as item_index,
   u.item_id,
   u.version_id,
   v.body->>'conceptId' as concept_id,
   coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
   coalesce(c.subject, 'General') as subject,
   coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
   ma.confidence,
   traps.question_answer_indices(v.body) as key_indices,
   cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0 as is_answered,
   (cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0
     and coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body)) as is_correct
  from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
  join gate.versions v on v.id = u.version_id
  left join traps.concepts c on c.concept_id = v.body->>'conceptId'
  left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
 ),
 totals as (
  select
   count(*)::int as total_items,
   count(*) filter (where is_answered)::int as answered,
   count(*) filter (where is_correct)::int as correct,
   count(*) filter (where is_answered and not is_correct)::int as wrong,
   count(*) filter (where not is_answered)::int as skipped
  from graded
 ),
 conf_rows as (
  select
   coalesce(confidence, 'unmarked') as conf,
   count(*) filter (where is_correct)::int as r_cnt,
   count(*) filter (where is_answered and not is_correct)::int as w_cnt
  from graded
  where is_answered
  group by coalesce(confidence, 'unmarked')
 ),
 past_misses as (
  select ms.id as sid, (elem->>'conceptId') as concept_id, (elem->>'title') as title, (elem->>'subject') as subject
  from traps.mock_sessions ms,
   lateral jsonb_array_elements(coalesce(ms.result->'missedConcepts', '[]'::jsonb)) elem
  where ms.student_id = v_student and ms.submitted_at is not null and ms.id <> v_session.id
  union all
  select distinct v_session.id, g.concept_id, g.title, g.subject
  from graded g where g.is_answered and not g.is_correct and g.concept_id is not null
 ),
 recurring as (
  select concept_id, max(title) as title, max(subject) as subject, count(distinct sid)::int as mocks_missed
  from past_misses
  group by concept_id
  having count(distinct sid) >= 2
  order by mocks_missed desc, max(title)
  limit 10
 )
 select jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'submittedAt', clock_timestamp(),
  'totalItems', t.total_items,
  'answered', t.answered,
  'correct', t.correct,
  'wrong', t.wrong,
  'skipped', t.skipped,
  'score', round((t.correct * v_mark_right + t.wrong * v_mark_wrong)::numeric, 2),
  'maxScore', round((t.total_items * v_mark_right)::numeric, 2),
  'markCorrect', v_mark_right,
  'markWrong', round(v_mark_wrong::numeric, 2),
  'byConfidence', jsonb_build_object(
   'sure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'sure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unsure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unsure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'guess', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'guess'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unmarked', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unmarked'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0))
  ),
  'confidentMisses', jsonb_build_object(
   'count', (select count(*)::int from graded where is_answered and not is_correct and confidence = 'sure'),
   'marksLost', round(((select count(*) from graded where is_answered and not is_correct and confidence = 'sure') * abs(v_mark_wrong))::numeric, 2),
   'items', coalesce((select jsonb_agg(jsonb_build_object('itemId', item_id, 'conceptId', concept_id, 'title', title, 'subject', subject) order by item_index)
     from graded where is_answered and not is_correct and confidence = 'sure'), '[]'::jsonb)
  ),
  'guessAccuracy', (
   select jsonb_build_object(
    'answered', count(*)::int,
    'correct', count(*) filter (where is_correct)::int,
    'rate', case when count(*) > 0 then round((count(*) filter (where is_correct)::numeric / count(*)::numeric) * 100, 1) else null end,
    'breakEvenRate', v_break_even
   )
   from graded where is_answered and confidence = 'guess'
  ),
  'recurringTopics', coalesce((select jsonb_agg(jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject, 'mocksMissed', mocks_missed)) from recurring), '[]'::jsonb),
  'missedConcepts', coalesce((select jsonb_agg(distinct jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject)) from graded where is_answered and not is_correct and concept_id is not null), '[]'::jsonb),
  'bySubject', coalesce((select jsonb_agg(jsonb_build_object(
   'subject', s.subject, 'total', s.total, 'correct', s.correct, 'wrong', s.wrong, 'skipped', s.skipped
  ) order by s.subject) from (
   select subject, count(*)::int as total, count(*) filter (where is_correct)::int as correct,
    count(*) filter (where is_answered and not is_correct)::int as wrong,
    count(*) filter (where not is_answered)::int as skipped
   from graded group by subject
  ) s), '[]'::jsonb)
 )
 into v_result
 from totals t;

 update traps.mock_sessions
 set submitted_at = clock_timestamp(), result = v_result
 where id = v_session.id;

 return v_result;
end;
$$;

create or replace function traps.mock_result(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return (
  select ms.result from traps.mock_sessions ms
  where ms.id = p_session_id and ms.student_id = gate.actor() and ms.submitted_at is not null
 );
end;
$$;

create or replace function traps.recent_mocks(p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'sessionId', ms.id,
   'profileId', ms.profile_id,
   'startedAt', ms.started_at,
   'submittedAt', ms.submitted_at,
   'score', ms.result->'score',
   'maxScore', ms.result->'maxScore',
   'correct', ms.result->'correct',
   'wrong', ms.result->'wrong',
   'skipped', ms.result->'skipped',
   'totalItems', ms.result->'totalItems'
  ) order by ms.submitted_at desc)
  from (
   select * from traps.mock_sessions
   where student_id = gate.actor() and submitted_at is not null
   order by submitted_at desc
   limit least(greatest(coalesce(p_limit, 10), 1), 20)
  ) ms
 ), '[]'::jsonb);
end;
$$;

revoke all on function
 traps.version_findings(uuid),
 traps.list_released_contrasts(),
 traps.contrast_card_for_concept(text),
 traps.contrast_set(uuid, int),
 traps.start_mock(text),
 traps.save_mock_answer(uuid, int, int[], text, boolean, boolean),
 traps.submit_mock(uuid),
 traps.mock_result(uuid),
 traps.recent_mocks(int)
from public, authenticated, anon;

grant execute on function
 traps.list_released_contrasts(),
 traps.contrast_card_for_concept(text),
 traps.contrast_set(uuid, int),
 traps.start_mock(text),
 traps.save_mock_answer(uuid, int, int[], text, boolean, boolean),
 traps.submit_mock(uuid),
 traps.mock_result(uuid),
 traps.recent_mocks(int)
to recall_web;

commit;
