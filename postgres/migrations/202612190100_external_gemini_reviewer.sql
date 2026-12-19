-- A reviewer model for Gemini, so verdicts from a Gemini review (docs/MEDMCQA-REVIEW.md) are recorded
-- under a member whose model says Gemini, not under External reviewer 1. Its own family, because it is a
-- different model family from the reviewers already listed. The owner still creates and verifies the
-- member (docs/MEDMCQA-REVIEW.md); this only adds the model it points to.
begin;
insert into gate.ai_models(model, family) values ('external-gemini', 'gemini') on conflict do nothing;
commit;
