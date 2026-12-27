---
name: verify
description: Check a change to Recall by running its tests, build and browser flows. Use after changing code, styles, migrations or content tooling, and before calling work finished.
---

# Verify Recall

Commands and CI jobs are described in `AGENTS.md`. This is the order to run them in.

## Always

```sh
npm ci
node --test tests/design-tokens.test.mjs tests/ux-contracts.test.mjs   # seconds
npm run typecheck
npm test            # about 3 minutes, uses PGlite, no database needed
npm run build
npm run check:bundles -- --strict
npm run test:e2e    # needs the build; review desk with fixture data, mobile and desktop
```

Set `CHROMIUM_PATH` if Chromium is not on the default path. In a Claude cloud session it is `/opt/pw-browsers/chromium`.

## When it applies

| Change                            | Also run                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| Migrations or SQL                 | `node --test tests/native-migrations.mjs` (native PostgreSQL 17; set `PG_BINDIR` if needed) |
| Mock-test traps                   | `npm run test:e2e:traps`                                                                    |
| Guest baseline or landing         | `npm run test:e2e:guest`                                                                    |
| Sign-in or staging flows          | `npm run test:e2e:staging`                                                                  |
| `video/` or components it imports | the `video/` commands in `AGENTS.md`                                                        |
| MedMCQA content or reviews        | the MedMCQA commands in `AGENTS.md`                                                         |

## Look at it

For anything visible, open the changed screen at 360 px and 1440 px wide and compare it with `DESIGN.md`.

## Never

- Point tests or scripts at the production Neon database.
- Set `LOCAL_FIXTURE_PREVIEW=1` on a hosted deployment.
- Release content or approve a production deploy. Those are the owner's steps.

## Baseline

On `main`, 24 December 2026: 584 tests passed and 1 was skipped; type check and build passed; 56 of 56 browser tests passed. The native PostgreSQL suites were not run.
