# Security principles

Points marked (assumed) were inferred from the code and need the owner to confirm them.

**Protect**

- Learner accounts, guest progress and answer history
- Unreleased questions, answer keys and reviewer decisions
- The review, rights and release record for each item
- Database, email and AI provider credentials

**Boundaries**

- Browser to server: never trust the client for roles, answers, timing or release state.
- Student, reviewer, lead and AI agent roles are separate. The database enforces what each may do; see `docs/04_ARCHITECTURE.md`.
- Fixture and lab modes are for local use only.

**Realistic threats:** one learner reading another's data, answer keys reaching the browser early, a role gaining release rights, and automated guest sign-ups. (assumed)

**Out of scope:** attackers who control the learner's own device, and preventing screenshots of released questions. (assumed)

**Needs the owner's approval:** production deploys and migrations, releasing content, rights attestations, deleting accounts, changing roles, and new services that receive learner data.

**Routine, no approval needed:** local tests, fixture data, and changes on a branch.
