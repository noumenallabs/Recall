# Recall explainer video

Remotion 4.0.550 project: a 3-minute tour of Recall for new students, in three versions.
The script is in SCRIPT.md.

| Composition            | Size      | For                 |
| ---------------------- | --------- | ------------------- |
| RecallExplainer-phone  | 1080×1920 | phone, upright      |
| RecallExplainer-ipad   | 1440×1080 | iPad, held sideways |
| RecallExplainer-laptop | 1920×1080 | laptop or desktop   |

Each scene also has its own composition, `S-<scene>-<device>`, for checking one scene.

```sh
npm ci
npm run dev                                   # Remotion Studio
npx remotion bundle                           # writes build/
npx remotion render build RecallExplainer-laptop out/recall-explainer-laptop.mp4 --concurrency=3
node scripts/stills.mjs S-paper-phone:120,330 # checking stills from build/, into out/
python3 scripts/sheet.py out/sheet.png out/s-*.png
```

Fonts are local (public/fonts), so rendering needs no network. If Remotion can't download its
render browser, set REMOTION_BROWSER to a Chrome Headless Shell binary.

## How the screens are made

The video shows Recall's real components, not drawings of them.

- **Device widths.** `scripts/container-queries-loader.cjs` rewrites Recall's `@media` width rules
  into container queries and `vw`/`vh` into `cqw`/`cqh`, so each device frame lays the app out at
  its own CSS width (phone 400, iPad 1180, laptop 1440).
- **Shims** (`src/shims`, aliased in `remotion.config.ts`): `next/link`, `next/navigation`,
  `lucide-react` (icons from Lucide's SVG files, as data) and `server-only`.
- **Scripted backend.** `app/student-actions` and `app/question-issue-actions` are swapped for
  `src/data/backend.ts`. Answers are graded with the real keys and rationales of eight released
  questions (`src/data/questions.ts`). Sample numbers are in `src/data/sample.ts`.
- **Server pages** (concept clearance, question reports, settings, the question bank) are rebuilt
  in `src/pages/recreated.tsx` with the same markup, fed sample data. Keep them in step with
  `app/(student)/…` when those pages change.
- **Driving.** `src/app/drive.tsx` clicks and types through each screen. Every state is rebuilt
  from scratch with a fresh browser store, so any frame renders the same on its own.
- **Fixed clock.** `src/setup.ts` sets the date to 10 December 2026, 9:30 in India.

Remotion is free for individuals and companies of up to 3 people; larger companies need a licence.
