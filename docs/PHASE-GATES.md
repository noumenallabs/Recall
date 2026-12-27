# NEET PG + INI-CET delivery gates

The v3 pack controls both scope and sequence. A technical check cannot substitute for a named medical reviewer, a signed founder gate, or real study outcomes. The gates are recorded in `PROJECT_STATE.md`; this file is a checklist, not a sign-off.

| Phase                           | Exit evidence                                                                                                                                                                                   | Status                                                                 |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| M0 Foundations                  | Verified private staging URL with HTTPS; actual owner-approved email sign-in; hosted role and publication verification; named medical lead, reference policy and founder sign-off               | Local engineering and native dry runs in progress; external gates open |
| M1 Cardiovascular content draft | Lead-approved concept list; 50 review-ready notes, 250 original questions, per-claim citations or unresolved-anchor flags; two reviewers exercise 20 items each                                 | Not started: M0 sign-off required                                      |
| M2 Review and pilot app         | ≥40 concepts with reviewed note and ≥4 approved questions each; blinded holdouts; accessibility, mobile workflow, stopped unapproved publication, dry run/restore, signed private pilot release | Not started                                                            |
| M3 Five-week pilot              | Consent and preregistration; 15–20 real students invited by owner; D30 unseen tests with reserved holdouts; analysis and GO/ITERATE/STOP                                                        | Not started                                                            |
| M4 Expansion                    | Signed GO; next 3 systems use the same medical, rights and user safety gates                                                                                                                    | Not started                                                            |
| M5 Breadth                      | Expand the curriculum and implement distinct, versioned exam profiles based on approved current official sources                                                                                | Not started                                                            |
| M6 Public launch                | Public approval, legal and privacy review, release audit, load/accessibility/security checks and backup/rollback verification                                                                   | Not started                                                            |
| M7 Maintenance                  | Owner-approved correction pathway, review capacity and monitored schedules tied to live release                                                                                                 | Not started                                                            |

## Founder inputs to close M0

1. Approve the **private** web hosting destination, the PostgreSQL host and the SMTP sender. Supabase may host PostgreSQL without being required for app login. Set credentials through the host's secret manager, never in a message.
2. Appoint a qualified medical lead and confirm the credential check outside the app. Set the reference order, citation rules and draft scope. The owner can use the command below only after a human performed the verification and recorded its receipt.
3. Verify the private staging URL from a fresh browser and complete the real delivery and reviewer authority checks in `STAGING.md`. Record the exact evidence references in `PROJECT_STATE.md`; do not mark the gate closed merely because the local simulation passed.

## What can run today without hosting

`npm run check`, `npm run test:e2e`, `npm run test:e2e:staging`, and `npm run test:restore` run against local fixtures and disposable native PostgreSQL. The last command restores a custom-format synthetic backup into a separate database and rechecks restricted privileges. In production, encrypted off-host backups, cluster roles, runtime configuration, SMTP and an actual timed restore need their own checks. Database backups may contain private data; never add them to Git or attach them to chat.
