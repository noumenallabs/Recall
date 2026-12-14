# Recall explainer video

Remotion 4.0.550 project for a 72-second explainer for new Recall students. The plan and script are in SCRIPT.md.

```sh
npm ci
npm run dev                 # Remotion Studio: preview and edit
npx remotion render RecallExplainer out/recall-explainer.mp4
```

Fonts are local (public/fonts), so rendering needs no network. If Remotion can't download its
render browser, set REMOTION_BROWSER to a Chrome Headless Shell binary (see remotion.config.ts).

Remotion's agent skills are in .agents/skills (installed with `npx remotion skills add`).
Remotion is free for individuals and companies of up to 3 people; larger companies need a licence.
