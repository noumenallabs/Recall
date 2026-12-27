# Recall release gate — 7 December 2026, 08:00 IST

## Decision

The timestamp is permission to _test and release if ready_, not to waive release evidence. Technical tests, human approvals, and actual hosting verification are separate. A missing check is NO-GO, not SKIPPED/PASS. Never promote unreviewed authored content.

| Target                             | Required evidence                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local engineering candidate        | Source snapshot, test logs, content inventory/validation, recorded gaps                                                                                                                                                                                                                                                                          |
| Existing private synthetic preview | Owner-only audience via Sites API; no audience changes; only fictional data; actual candidate bundle smoke, mobile flow and no draft/native API exposure. Do not confuse a Next local lab change with a static bundle update. If no changed independently tested candidate bundle exists, keep the current version.                              |
| Private student pilot              | M0 evidence (real private HTTPS host, PostgreSQL, OTP and runtime access/audit; medical lead, reference policy and founder sign-off); M1 and M2 version-specific review/rights thresholds with eligible questions, holdouts and an expressly approved pilot release. Do not use the static preview as the target or invite anyone automatically. |
| Full public app                    | Above plus actual M3–M6 evidence per PHASE-GATES.md; forecast or synthetic rehearsal does not count.                                                                                                                                                                                                                                             |

## Run from a clean isolated checkout/snapshot on Dot

1. Inspect PROJECT_STATE.md, git status and changes; record exact tree/commit and timestamps. Confirm no secrets or draft content in a hosted preview archive. Do not read or publish credentials.
2. Run `npm run check`. Verify on native PostgreSQL and Chromium rather than claiming emulators are production.
3. Point `PG_BINDIR` and `CHROMIUM_PATH` at the installed Dot dependencies (the existing neighboring PostgreSQL 17 and Chromium installs may be reused). Run `npm run test:e2e:lab`, `npm run test:e2e:staging`, `npm run test:draft-native` and `npm run test:restore`; inspect browser screenshots/mobile and review the actual sign-in/sign-out and rights/role checks. Lab learner identities and SMTP delivery are fictional/loopback only.
4. Confirm actual release destination before any promotion; record current deploy and rollback reference. After an authorized deployment, independently verify the new version and correct access at its live URL; roll back a regression without changing audience. Report exact draft, reviewed and released counts separately.
5. At 08:00 IST report SHIPPED with exact scope and verified URL or NO-GO with the blocking gates. Do not promise a real deployment without a supported target and all approvals.

## Candidate staged before 08:00

- Synthetic preview candidate: Sites v2 saved but **not deployed**, project `appgprj_6b158992b8548191830f632f0d484930`, version `appgprj_6b158992b8548191830f632f0d484930~appgver_1dcbe905ea7481919bfdc978092dac4e`, source commit `6b281d0c3d056264d1d48a2a47752a072c2761f3`. Prior live v1 is the rollback target; verify current live and audience before advancing. Five archived files are the manifest and four static assets. No native app, drafts, accounts, or API.
- Static candidate test: from sibling `recall-share-preview`, start a local fixture test server for `dist` on 4197; run `CHROMIUM_PATH=... node verify-preview.cjs`. The exact local candidate passed 390 and 1440 px with no uncaught errors or horizontal scroll. Source directory is separate from the native Next.js app. Run the native Sites owner-only deploy on the saved v2 only after the 08:00 gate checks; do not create a duplicate version. The expected private URL is https://recall-study-preview.hopefuldune4.chatgpt.site.
- A student release's no-go does not turn this synthetic preview update into a medical or product launch. Record separate outcomes.

## Draft inventory

Use `node content/cardiovascular-draft/inventory.mjs` and `node content/cardiovascular-draft/export-all.mjs <private-directory>` to regenerate the authoring packet. The native intake test is disposable and must report the same draft counts with zero medical reviews and zero releases. It separately exercises rejection of a fully approved _fictional_ transfer example. Browser QA for reviewer pagination uses the original 40-item batch and confirms both pages and a risk filter.
