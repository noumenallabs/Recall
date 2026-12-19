# Agent Guidelines

## Pre-commit hooks

This repository uses [Lefthook](lefthook.yml) to run fast static checks in parallel on staged files before commits.

- Install dependencies and Git hooks in a local checkout:
  ```sh
  npm install
  ```
- Install or repair hooks manually:
  ```sh
  npx lefthook install
  ```
- Run all configured pre-commit checks against currently staged files:
  ```sh
  npx lefthook run pre-commit
  ```
- In CI or non-Git environments, `prepare` skips hook installation automatically (`CI=true npm ci` exits `0` without touching `.git/hooks`).

## Fast local verification commands

Run these before committing UI, library, or TypeScript changes:

```sh
node --test tests/design-tokens.test.mjs
node --test tests/ux-contracts.test.mjs
npm run typecheck
```

For changes under `video/src/` (when `video/node_modules` is installed):

```sh
cd video && npm run lint
cd video && ./node_modules/.bin/prettier --check src
```

## Full local gate

Before opening or updating a pull request, run the full local gate:

```sh
npm test                  # node --test tests/*.test.mjs (database tests use PGlite)
npm run build             # Next.js production build
npm run typecheck         # tsc --noEmit
npm run check             # test, build, and typecheck together
```

Browser and native PostgreSQL suites (run when modifying UI flows, auth, or SQL migrations; see `.github/workflows/ci.yml`):

```sh
npm run test:e2e
node --test tests/native-migrations.mjs
npm run test:e2e:staging
npm run test:e2e:traps
npm run test:e2e:guest
npm run test:e2e:paging
npm run test:e2e:lab
npm run test:draft-native
npm run test:e2e:draft
npm run test:restore
```
