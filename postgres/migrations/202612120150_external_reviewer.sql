-- External AI reviewers. Reviews made outside this system arrive as files that the owner carries
-- between the reviewer and ops/agent-review.mjs. Their model names are neutral ('external-N') and
-- share family 'external'. Claude model names are unchanged.
begin;
alter table gate.ai_models drop constraint ai_models_model_check;
alter table gate.ai_models add constraint ai_models_model_check
 check (model ~ '^claude-[a-z0-9-]+$' or model ~ '^external-[a-z0-9-]+$');
insert into gate.ai_models(model, family) values ('external-1', 'external') on conflict do nothing;
commit;
