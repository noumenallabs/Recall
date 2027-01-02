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
- Install `video/` dependencies before committing changes under `video/src/` or `video/player/` (required by the `video-lint` pre-commit hook):
  ```sh
  npm --prefix video ci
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

### Path-gated CI behavior

`.github/workflows/ci.yml` runs a lightweight `changes` job first using native `git diff --name-only` and gates heavy downstream jobs without using workflow-level `paths`/`paths-ignore` filters, so the required `local-gate` status check always runs and reports `success` or `failure`:

- **`app` gate** (`build`, 4-shard `test-and-typecheck`, `content-bank-tests`, `native-pg`, `e2e-fixture`, `e2e-pg`): enabled unless every changed file is in a non-runtime path (`docs/`, root `*.md` except `DESIGN.md`, `.claude/`, `analysis/`, `reviews/`, or `video/`). Match locally with the **Root app checks** below.
- **`video` gate** (`video-checks`): enabled when any changed file matches `video/`, `components/`, `lib/`, `app/**/*.css`, `package.json`, `package-lock.json`, `tsconfig.json`, or `.github/workflows/ci.yml`. Runs video lint, Remotion build, help-tour player build, and the root `video/src/` contract tests (`node --test tests/design-tokens.test.mjs tests/bookmark-tags.test.mjs tests/offline-pack.test.mjs tests/saved-bank-page.test.mjs`) so `video/`-only pull requests stay covered when the `app` gate is skipped. Match locally with **`video/` and help-tour player checks** below.
- **`medmcqa_concepts` and `medmcqa_review` gates** (`medmcqa-checks`): enabled only when MedMCQA concept or review paths change; otherwise `medmcqa-checks` is skipped cleanly. Match locally with **MedMCQA checks** below.
- **Fail-open safety**: every push to `main` (a green run there allows a deploy), `workflow_dispatch`, empty or unresolvable diff bases (e.g. rebased pushes to `main`), and edits to `.github/workflows/ci.yml` set `app=true` and `video=true` so full verification runs unconditionally.
- **`local-gate`**: runs with `if: always()` and fails if `changes` did not succeed or if any job failed, was cancelled, or was skipped while its gate output was `true`.

### Production deployment guardrails

`.github/workflows/deploy.yml` runs a pre-deploy `verify` job (without access to the `production` environment or Vercel secrets) before `deploy` (`needs: verify`):

- **Manual `workflow_dispatch` runs**: `verify` fails fast unless `github.ref == 'refs/heads/main'` and `github.sha` has a completed `Recall checks` workflow run on `main` with `event == 'push'`, `conclusion == 'success'`, and a non-null `head_repository.full_name == github.repository` (failing closed on `head_repository: null`, foreign repositories, or non-push events).
- **Automatic `workflow_run` runs**: `verify` preserves the existing checks requiring a completed `push` run of `Recall checks` from `github.repository` on `main` with `conclusion == 'success'`.
- **GitHub `production` environment requirement**: Repo Settings → Environments → `production` must enforce a `main`-only `deployment_branch_policy` (`custom_branch_policies: true` with branch pattern `main`) alongside `required_reviewers`, because workflow changes alone cannot prevent a feature branch from altering its own workflow copy before requesting environment secrets. Repository owners can audit and apply this policy (preserving existing `required_reviewers` and `wait_timer`, reading admin credentials from `GH_TOKEN`, `GITHUB_TOKEN`, or `gh auth token`) with:
  ```sh
  node ops/configure-production-environment.mjs --check
  node ops/configure-production-environment.mjs --apply
  ```
- **Permissions**: `.github/workflows/deploy.yml` sets workflow-level `permissions: {}` and scopes minimal read permissions per job (`actions: read` for `verify` and `contents: read` for `deploy`).
- **Sparse checkout scope**: The `deploy` job checks out the verified commit with `filter: blob:none` and cone-mode `sparse-checkout` restricted to the Next.js app directories (`app`, `components`, `lib`, `content`, `public`) plus root config files.
- **Vercel packaging (`.vercelignore`)**: Root `.vercelignore` excludes non-app directories (`data/`, `reviews/`, `docs/`, `tests/`, `postgres/`, `video/`, `ops/`, `scripts/`, `analysis/`, `.github/`, `.claude/`) and non-app root files (`/*.md`, `/lefthook.yml`, `/playwright.base.ts`, `/playwright*.config.ts`) so both CI and local `vercel deploy` runs upload only the Next.js build surface.
- **Local verification**: Run `node --test tests/deploy-workflow.test.mjs` after editing `.github/workflows/deploy.yml` or `.vercelignore`.

### PR assets branch (`stitch/pr-assets`)

`stitch/pr-assets` is an **orphan asset-only branch** used to store PR screenshots under `pr-assets/`:

- **Allowed files only**: the branch tree must contain only `pr-assets/` and a short `README.md`. Do **not** commit `.github/workflows/` or any application source files to `stitch/pr-assets`, because GitHub Actions reads workflow files from the pushed branch and stale workflows on `stitch/pr-assets` trigger CI runs on every screenshot upload.
- **Never branch from `main`**: do not recreate or reset `stitch/pr-assets` from `main` or any branch containing `.github/workflows/`. Always start from an orphan root commit (`git checkout --orphan` or `ops/orphan-pr-assets-branch.mjs`).
- **Preserve existing asset paths**: never rename or delete existing paths under `pr-assets/`, because historical pull requests embed screenshots via branch-ref URLs (`https://github.com/noumenallabs/Recall/blob/stitch/pr-assets/pr-assets/...`).
- **Cutover & rollback**: use `ops/orphan-pr-assets-branch.mjs` to rebuild `stitch/pr-assets` as a clean orphan commit while preserving `pr-assets/` intact, creating a backup ref (`backup/stitch-pr-assets-pre-orphan`), and updating the remote safely with `--force-with-lease`:
  ```sh
  node ops/orphan-pr-assets-branch.mjs                                  # dry-run: build & verify locally without pushing
  node ops/orphan-pr-assets-branch.mjs --execute --verify-urls default  # create backup ref, lease-checked force push, verify PR image URLs
  node ops/orphan-pr-assets-branch.mjs --rollback --execute             # restore pre-cutover tip from backup/stitch-pr-assets-pre-orphan
  ```

### Fast static checks

Run these before committing UI, library, TypeScript, or workflow changes:

```sh
node --test tests/design-tokens.test.mjs
node --test tests/ux-contracts.test.mjs
node --test tests/workflow-pinning.test.mjs
node --test tests/setup-pg17-action.test.mjs
node --test tests/deploy-workflow.test.mjs
node --test tests/configure-production-environment.test.mjs
node --test tests/setup-playwright-action.test.mjs
node --test tests/lefthook-config.test.mjs
npm run typecheck
```

For quick lint/format checks under `video/src/` and `video/player/` (requires `npm --prefix video ci`, which is also required by the `video-lint` pre-commit hook):

```sh
cd video && npm run lint
cd video && ./node_modules/.bin/prettier --check src player
```

### Root app checks

Install root dependencies and run the standard verification gate:

```sh
npm ci
npm test                                               # node --test tests/*.test.mjs (full unsharded suite; database checks use PGlite)
node scripts/test-groups.mjs unit --shard=1/4          # replay a single CI test-and-typecheck shard locally (1/4..4/4)
npm run test:content-bank                              # replay the dedicated CI content-bank-tests job locally
npm run test:bench                                     # RECALL_BENCH=1 node --test --test-concurrency=1 ... (opt-in wall-clock timing checks)
npm run typecheck                                      # tsc --noEmit (excludes video/)
npm run build                                          # next build
npm run check:bundles -- --strict                      # check student route First Load JS and chunk purity
npm run check                                          # npm test && npm run build && npm run typecheck && npm run check:bundles -- --strict
```

In CI, the `tests/*.test.mjs` suite is partitioned by `scripts/test-groups.mjs` (guarded by `tests/ci-test-groups.test.mjs`):
- **`test-and-typecheck`** runs as a 4-shard matrix (`shard: [1, 2, 3, 4]`, `fail-fast: false`) with a slim sparse checkout (omitting the five large 306 MiB `data/content/` question/review directories while keeping `data/content/normalized/policy` and `concepts.json`). Shard `1/4` runs `npm run typecheck` once, and each shard runs `node scripts/test-groups.mjs unit --shard=<index>/4` over all `tests/*.test.mjs` files outside `CONTENT_BANK_TESTS`.
- **`content-bank-tests`** runs in parallel under the `app` gate (and is required by `local-gate`), checks out the large `data/content/` datasets once, and runs `npm run test:content-bank` (`tests/import-medmcqa.test.mjs`, `tests/import-traps.test.mjs`, and `tests/medmcqa-external-review.test.mjs`).

Locally, `npm test` continues to run all `tests/*.test.mjs` files without sharding; use `node scripts/test-groups.mjs unit --shard=<index>/4` or `npm run test:content-bank` to replay a failing CI job directly.

Wall-clock latency assertions in `tests/*.test.mjs` are gated behind `RECALL_BENCH=1` so concurrent `npm test` / `npm run check` runs stay deterministic while keeping all query-plan, scan-count, payload-size, cache-identity, and integrity checks active. Run `npm run test:bench` to execute all benchmark-bearing test files sequentially (`--test-concurrency=1`) with `RECALL_BENCH=1`.

Additional browser and native PostgreSQL suites (run in `.github/workflows/ci.yml` `local-gate` alongside `build`, `test-and-typecheck`, `content-bank-tests`, `video-checks`, and `medmcqa-checks`):

```sh
npx playwright install chromium
npm run test:e2e
npm run test:e2e -- --shard=1/3          # run a single CI fixture shard (<n>/3: 1/3, 2/3, or 3/3)
node --test tests/native-migrations.mjs
npm run test:e2e:staging
npm run test:e2e:traps
npm run test:e2e:guest
npm run test:e2e:paging
npm run test:e2e:lab
npm run test:e2e:shortcuts
npm run test:draft-native
npm run test:e2e:draft
npm run test:restore
```

Failed Playwright runs inherit `trace: 'retain-on-failure'` and `screenshot: 'only-on-failure'` from `playwright.base.ts`, writing `trace.zip` and a failure PNG into each suite's configured output directory (`test-results/`, `lab-test-results/`, `staging-test-results/`, `cardiovascular-test-results/`, `traps-test-results/`, `guest-test-results/`, `paging-test-results/`, or `shortcuts-test-results/`). Inspect a saved trace locally (or from a downloaded CI failure artifact) with:

```sh
npx playwright show-trace <output-dir>/<test-run>/trace.zip
```

### `video/` and help-tour player checks

Root `tsconfig.json` excludes `video/`, so root `npm run check` does not verify `video/`. The `video-checks` CI job is required by `local-gate` and also runs the root contract tests that inspect `video/src/` (`tests/design-tokens.test.mjs`, `tests/bookmark-tags.test.mjs`, `tests/offline-pack.test.mjs`, and `tests/saved-bank-page.test.mjs`), keeping `video/`-only PRs covered when `test-and-typecheck` is skipped. The `video-lint` pre-commit hook runs ESLint, Prettier, and `tsc -p tsconfig.typecheck.json` (requiring `npm --prefix video ci`) before committing changes under `video/src/` or `video/player/`; whenever you change shared components, types, stylesheets, or files under `video/`, run the same checks locally.

**Prerequisite:** Install root dependencies (`npm ci`) before installing or linting `video/` dependencies so `video/` TypeScript checking can resolve root type declarations and root contract tests can load `@electric-sql/pglite`.

```sh
npm ci
npm --prefix video ci
npm --prefix video run lint                                            # eslint src player && tsc -p tsconfig.typecheck.json
npm --prefix video run build                                           # remotion bundle
(cd video && node scripts/build-player.mjs /tmp/help-tour-check)       # verify help-tour player build without modifying public/help-tour/
node --test tests/design-tokens.test.mjs tests/bookmark-tags.test.mjs tests/offline-pack.test.mjs tests/saved-bank-page.test.mjs  # root contract tests that inspect video/src/
```

Notes:
- Pass a temporary output directory (such as `/tmp/help-tour-check` locally or `"$RUNNER_TEMP/help-tour-check"` in CI) to `video/scripts/build-player.mjs` so verification does not overwrite tracked files in `public/help-tour/` or leave untracked output in `video/out/`.
- `video/scripts/build-player.mjs` resolves `player/entry.tsx` relative to `process.cwd()`, so invoke it from the `video/` directory.

### MedMCQA checks

The `medmcqa-checks` CI job is required by `local-gate` and validates MedMCQA concept decisions and external review files when relevant paths change. Run these commands locally when modifying files under `data/content/medmcqa/`, `data/content/normalized/concepts.json`, `reviews/medmcqa-g1/`, `scripts/check-medmcqa-review.mjs`, or `ops/import-external-review.mjs`:

```sh
npm run check:medmcqa-concepts                                        # validate MedMCQA concept decisions (python3)
npm run check:medmcqa-review                                          # validate reviews/medmcqa-g1/ (requires npm ci)
npm run check:medmcqa-review -- --no-git                              # skip git commit-order checks (matches non-PR CI runs)
npm run check:medmcqa-review -- --git-since main                      # check commit order only for reviews added after main (matches PR CI runs)
```

### Dependency audit

The `dependency-audit` job in `.github/workflows/ci.yml` audits both `package-lock.json` and `video/package-lock.json` for `high` and `critical` advisories and writes full severity summaries (including `moderate` and `low` findings) to the job summary. The job only reports; it does not block merges or deploys. Run the same checks locally:

```sh
npm audit --audit-level=high
npm --prefix video audit --audit-level=high
```

Notes:
- To inspect all advisories (including `moderate` and `low`), omit `--audit-level=high` (`npm audit` and `npm --prefix video audit`).
- Do not run `npm audit fix --force` in `video/` without verifying Remotion version alignment, as forced fixes can break pinned `@remotion/*` packages.
