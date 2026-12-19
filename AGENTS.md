# Repository Guidelines (AGENTS.md)

## Local Verification & CI Gate

Run these commands from the repository root before opening a pull request. The `local-gate` job in `.github/workflows/ci.yml` executes `npm run check` on every push and pull request.

```sh
npm run lint       # ESLint flat config (strict: eslint . --max-warnings 0)
npm test           # Unit & PGlite database tests (node --test tests/*.test.mjs)
npm run build      # Production Next.js build (next build)
npm run typecheck  # TypeScript check (tsc --noEmit)
npm run check      # Full local gate: lint, test, build, and typecheck
```

## Linting Conventions

- Root linting is configured in `eslint.config.mjs` using ESLint flat config with `eslint-config-next/core-web-vitals`, `eslint-config-next/typescript`, and `@eslint/js` recommended rules for `.mjs` scripts.
- `npm run lint` runs with `--max-warnings 0`; both errors and warnings fail the build.
- Intentionally unused variables, parameters, and caught errors must be prefixed with a leading underscore (`^_`).
- Do not weaken or disable React Hooks, TypeScript, or Next.js core lint rules to silence violations.
- The `video/` subproject maintains its own independent Remotion ESLint configuration (`video/eslint.config.mjs`) and `video/package.json` and is excluded from root ESLint scans.
