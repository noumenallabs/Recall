-- Past-exam questions kept apart from the study bank (docs/MEDMCQA.md).
--
-- question_reserve.past_exam_questions holds questions taken from past exam papers, starting with
-- MedMCQA's NEET PG dev split (collection 'medmcqa-neet-pg'). Nothing here reaches students: the
-- schema grants nothing to app, agent or student roles, and nothing reads it. Rows are written by the
-- owner connection that runs ops/import-medmcqa.mjs.
begin;

create schema if not exists question_reserve;
revoke all on schema question_reserve from public;

create table question_reserve.past_exam_questions (
  item_id text primary key check (item_id ~ '^[A-Za-z0-9][A-Za-z0-9-]{1,79}$'),
  collection text not null check (collection ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  source_id text not null,
  subject text not null check (length(btrim(subject)) > 0),
  stem text not null check (length(btrim(stem)) > 0),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 12),
  answer_index integer not null check (answer_index >= 0 and answer_index < 12),
  flags text[] not null default '{}',
  provenance jsonb not null default '{}'::jsonb check (jsonb_typeof(provenance) = 'object'),
  imported_at timestamptz not null default clock_timestamp()
);

create index past_exam_questions_collection_idx on question_reserve.past_exam_questions (collection, subject);

revoke all on question_reserve.past_exam_questions from public;

commit;
