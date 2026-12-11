-- Lets the owner approve with one AI reviewer account (min_reviewers = 1). The default stays 2; the live
-- setting is an owner decision made with:
--   update gate.ai_policy set min_reviewers = 1;
-- Every approval still needs the reviewer's blind answer to match the key, and any reject still blocks.
begin;
alter table gate.ai_policy drop constraint ai_policy_min_reviewers_check;
alter table gate.ai_policy add constraint ai_policy_min_reviewers_check check (min_reviewers >= 1);
commit;
