begin;

-- One owner-controlled switch that takes every MedMCQA question and every concept card made for
-- MedMCQA out of what students see, and puts them back, without touching the original bank.
-- Switching off removes them from traps.published (study, bank, sets and quizzes all read it);
-- reviews, releases, attempts and the items themselves are kept, so switching on restores them as
-- they were. Owner only: no app role can read or change it.
--
--   update gate.medmcqa_switch set enabled = false, changed_at = clock_timestamp(), note = '<why>';
--   update gate.medmcqa_switch set enabled = true,  changed_at = clock_timestamp(), note = '<why>';
create table gate.medmcqa_switch (
 singleton boolean primary key default true check (singleton),
 enabled boolean not null default true,
 changed_at timestamptz not null default clock_timestamp(),
 note text check (note is null or length(note) <= 500)
);
insert into gate.medmcqa_switch default values;
revoke all on gate.medmcqa_switch from public, anon, authenticated, recall_web, recall_agent, recall_lead, recall_student, recall_ai_reviewer, recall_auth_runtime;

-- A missing row counts as on, so deleting it cannot hide the bank by accident.
create function gate.medmcqa_enabled() returns boolean
language sql stable set search_path=pg_catalog,gate as $$
 select coalesce((select s.enabled from gate.medmcqa_switch s where s.singleton), true)
$$;
revoke execute on function gate.medmcqa_enabled() from public, anon, authenticated;

-- MedMCQA questions (gate.is_medmcqa_body) and the cards of concepts made for them
-- (provenance.cardFor "medmcqa", set by ops/import-medmcqa.mjs).
create function gate.from_medmcqa(p_body jsonb) returns boolean
language sql immutable set search_path=pg_catalog,gate as $$
 select gate.is_medmcqa_body(p_body)
     or coalesce(lower(btrim(p_body#>>'{provenance,cardFor}'))='medmcqa',false)
$$;
revoke execute on function gate.from_medmcqa(jsonb) from public, anon, authenticated;

create or replace function traps.compute_published(p_ids uuid[])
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
  and (gate.medmcqa_enabled() or not gate.from_medmcqa(v.body))
  and (p_ids is null or i.id = any(p_ids))
$$;

create trigger published_medmcqa_switch after insert or update or delete or truncate on gate.medmcqa_switch
 for each statement execute function traps.tg_published_all();

commit;
