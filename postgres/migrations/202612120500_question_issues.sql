begin;

-- Learner-initiated, categorical reports about the exact version that was graded.
-- Keep no learner free text. Removing the attempt also removes its issue reports.
create table traps.question_issues (
 student_id uuid not null references gate.members(user_id),
 attempt_id bigint not null references traps.attempts(id) on delete cascade,
 item_id uuid not null,
 version_id uuid not null,
 kind text not null check (kind in ('answer_key','wording','media','explanation')),
 created_at timestamptz not null default clock_timestamp(),
 primary key (student_id, version_id, kind),
 foreign key (item_id, version_id) references gate.versions(item_id,id)
);
create index question_issues_attempt_idx on traps.question_issues(attempt_id);
create index question_issues_review_idx on traps.question_issues(version_id,kind);
revoke all on traps.question_issues from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

create function traps.report_question_issue(p_item uuid,p_version uuid,p_kind text) returns boolean
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_attempt bigint;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 if p_kind is null or p_kind not in ('answer_key','wording','media','explanation') then
  raise exception 'invalid report category' using errcode='22023';
 end if;
 select a.id into v_attempt from traps.attempts a
 where a.student_id=v_student and a.item_id=p_item and a.version_id=p_version
 order by a.id desc limit 1;
 if v_attempt is null then raise exception 'no graded version to report' using errcode='55000'; end if;
 insert into traps.question_issues(student_id,attempt_id,item_id,version_id,kind)
 values(v_student,v_attempt,p_item,p_version,p_kind) on conflict do nothing;
 return true;
end;
$$;

create function traps.export_my_question_issues() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('itemId',r.item_id,'versionId',r.version_id,
  'category',r.kind,'createdAt',r.created_at) order by r.created_at,r.version_id,r.kind)
  from traps.question_issues r where r.student_id=gate.actor()),'[]'::jsonb);
end;
$$;

create function study_api.question_issue_summary(p_limit integer default 100)
returns table(item_id uuid, version_id uuid, category text, reports bigint, last_report timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() not in ('lead_reviewer','admin') or gate.role_of() is null
    or not exists(select 1 from gate.members m where m.user_id=gate.actor() and m.credential_verified_at is not null)
 then raise exception 'not permitted' using errcode='42501'; end if;
 return query select r.item_id,r.version_id,r.kind,count(*),max(r.created_at)
 from traps.question_issues r group by r.item_id,r.version_id,r.kind
 order by max(r.created_at) desc,r.version_id,r.kind limit least(greatest(coalesce(p_limit,100),1),200);
end;
$$;
revoke all on function traps.report_question_issue(uuid,uuid,text),traps.export_my_question_issues(),study_api.question_issue_summary(integer)
 from public, authenticated, anon;
grant execute on function traps.report_question_issue(uuid,uuid,text),traps.export_my_question_issues() to recall_web;
grant execute on function study_api.question_issue_summary(integer) to recall_lead;

commit;
