# AGENTS.md

Instructions for contributors and coding agents working in this repository.

## Repository layout

- Root (`app/`, `components/`, `lib/`, `tests/`): Next.js 16 (App Router, TypeScript) web app.
- `video/`: Remotion explainer video and help-tour player subproject. Files in `video/src/` import live components, types, and stylesheets directly from `components/`, `lib/`, and `app/`.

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

## Local verification commands

### Fast static checks

Run these before committing UI, library, or TypeScript changes:

```sh
node --test tests/design-tokens.test.mjs
node --test tests/ux-contracts.test.mjs
npm run typecheck
```

For quick staged/format checks under `video/src/` (when `video/node_modules` is installed):

```sh
cd video && npm run lint
cd video && ./node_modules/.bin/prettier --check src
```

### Root app checks

Install root dependencies and run the standard verification gate (the `local-gate` job in `.github/workflows/ci.yml` executes `npm run check` on every push and pull request):

```sh
npm ci
npm run lint              # ESLint flat config (strict: eslint . --max-warnings 0)
npm test                  # node --test tests/*.test.mjs (database checks use PGlite)
npm run typecheck         # tsc --noEmit (excludes video/)
npm run build             # next build
npm run check             # npm run lint && npm test && npm run build && npm run typecheck
```

### Linting conventions

- Root linting is configured in `eslint.config.mjs` using ESLint flat config with `eslint-config-next/core-web-vitals`, `eslint-config-next/typescript`, and `@eslint/js` recommended rules for `.mjs` scripts.
- `npm run lint` runs with `--max-warnings 0`; both errors and warnings fail the build.
- Intentionally unused variables, parameters, and caught errors must be prefixed with a leading underscore (`^_`).
- Do not weaken or disable React Hooks, TypeScript, or Next.js core lint rules to silence violations.
- The `video/` subproject maintains its own independent Remotion ESLint configuration (`video/eslint.config.mjs`) and `video/package.json` and is excluded from root ESLint scans.

Additional browser and native PostgreSQL suites (run in `.github/workflows/ci.yml` `local-gate`):

```sh
npx playwright install chromium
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

### `video/` and help-tour player checks

Root `tsconfig.json` excludes `video/`, so root `npm run check` does not verify `video/`. Whenever you change shared components, types, stylesheets, or files under `video/`, run the same checks as the `video-checks` CI job.

**Prerequisite:** Install root dependencies (`npm ci`) before installing or linting `video/` dependencies so `video/` TypeScript checking can resolve root type declarations.

```sh
npm ci
npm --prefix video ci
npm --prefix video run lint                                           # eslint src && tsc
npm --prefix video run build                                          # remotion bundle
(cd video && node scripts/build-player.mjs /tmp/help-tour-check)      # verify help-tour player build without modifying public/help-tour/
```

Notes:
- Pass a temporary output directory (such as `/tmp/help-tour-check` locally or `"$RUNNER_TEMP/help-tour-check"` in CI) to `video/scripts/build-player.mjs` so verification does not overwrite tracked files in `public/help-tour/` or leave untracked output in `video/out/`.
- `video/scripts/build-player.mjs` resolves `player/entry.tsx` relative to `process.cwd()`, so invoke it from the `video/` directory.
