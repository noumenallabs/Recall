-- Owner-only staging for past-exam material. Do not expose through study_api.
begin;

create schema question_reserve;
revoke all on schema question_reserve from public;

create function question_reserve.valid_options(candidate jsonb) returns boolean
language sql immutable strict set search_path = pg_catalog as $$
  select case when jsonb_typeof(candidate) = 'array' then
    jsonb_array_length(candidate) between 2 and 12
    and not exists (
      select 1 from jsonb_array_elements(candidate) as x(option_body)
      where jsonb_typeof(option_body) is distinct from 'object'
         or jsonb_typeof(option_body -> 'text') is distinct from 'string'
         or option_body ->> 'text' !~ '[^[:space:]]'
    )
  else false end;
$$;
revoke all on function question_reserve.valid_options(jsonb) from public;

create table question_reserve.past_exam_questions (
  item_id text primary key check (item_id ~ '^[A-Za-z0-9][A-Za-z0-9-]{1,79}$'),
  collection text not null check (collection ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  source_id text not null check (source_id ~ '[^[:space:]]'),
  subject text not null check (subject ~ '[^[:space:]]'),
  stem text not null check (stem ~ '[^[:space:]]'),
  options jsonb not null check (question_reserve.valid_options(options)),
  answer_index integer not null check (
    case when jsonb_typeof(options) = 'array'
      then answer_index >= 0 and answer_index < jsonb_array_length(options)
      else false end
  ),
  flags text[] not null default '{}',
  provenance jsonb not null default '{}'::jsonb check (jsonb_typeof(provenance) = 'object'),
  imported_at timestamptz not null default clock_timestamp()
);

create index past_exam_questions_collection_idx on question_reserve.past_exam_questions (collection, subject);
revoke all on question_reserve.past_exam_questions from public;

-- Strip grants inherited through the creator's default ACLs without changing those defaults.
do $$
declare grantee_name text;
begin
  for grantee_name in
    select distinct pg_get_userbyid(a.grantee)
    from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname = 'question_reserve' and a.grantee not in (0, n.nspowner)
  loop
    execute format('revoke all on schema question_reserve from %I cascade', grantee_name);
  end loop;
  for grantee_name in
    select distinct pg_get_userbyid(a.grantee)
    from pg_class c cross join lateral aclexplode(c.relacl) a
    where c.oid = 'question_reserve.past_exam_questions'::regclass and a.grantee not in (0, c.relowner)
  loop
    execute format('revoke all on question_reserve.past_exam_questions from %I cascade', grantee_name);
  end loop;
end $$;
-- Deny rows to nonowners unless a future reviewed migration explicitly adds a policy.
alter table question_reserve.past_exam_questions enable row level security;

commit;
