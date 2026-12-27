# The missing pieces: design files

These are the design files for `docs/MISSING-PIECES-SPEC.md`. The live, editable version is the owner's "Recall: the missing pieces" Design canvas. This folder is a copy, so engineers can work from the repo.

- `png/`: a picture of each screen at 2× (390×844 phones, 1024×768 tablet).
- `screens/`: the source of each screen (`*.dc.html`), as saved on the canvas.
- `canvas.json`: the canvas layout, screen titles and the sticky notes (where each idea was borrowed from, and Recall's version).
- `render.cjs` and `screens/support.js`: redraw `png/` from `screens/` with `node docs/design/missing-pieces/render.cjs`. Set `CHROMIUM_PATH` if the project's Playwright has no matching browser.

**The pictures are drawn locally, not by the canvas viewer.** They match the canvas closely, but they only show the first state of interactive screens (7, 10, 13, 16), and fonts come from Google Fonts when the network allows. For behaviour, the spec is the source of truth: when a picture and the spec disagree, follow the spec.

All numbers, dates and names in the screens are examples. Production screens show real data, or say there is not enough of it (spec §1).

## Screens

| #   | Screen                                         | Picture                          | Spec             |
| --- | ---------------------------------------------- | -------------------------------- | ---------------- |
| 1   | Home: named revision queues                    | [Main](png/Main.png)             | §4.1             |
| 2   | After Check: the reveal                        | [Reveal](png/Reveal.png)         | §4.2, §5.4, §6.1 |
| 3   | Build a set: from where                        | [Builder](png/Builder.png)       | §5.1             |
| 4   | One mistake: when it leaves                    | [Mistake](png/Mistake.png)       | §4.3             |
| 5   | Mark sheet: readiness by subject               | [Readiness](png/Readiness.png)   | §5.3             |
| 6   | Grand test: where marks went                   | [GTResult](png/GTResult.png)     | §7.2             |
| 7   | Before Check: confidence shows the next review | [Confidence](png/Confidence.png) | §4.4             |
| 8   | Look-alike card                                | [Contrast](png/Contrast.png)     | §6.2             |
| 9   | Home: all caught up                            | [CaughtUp](png/CaughtUp.png)     | §4.5             |
| 10  | Pick subjects                                  | [Subjects](png/Subjects.png)     | §5.2             |
| 11  | Report a problem you can follow                | [Report](png/Report.png)         | §5.5             |
| 12  | Tablet: two-column paper                       | [Tablet](png/Tablet.png)         | §4.6             |
| 13  | First run: exam date, then the baseline        | [Start](png/Start.png)           | §4.7             |
| 14  | Baseline result                                | [Baseline](png/Baseline.png)     | §4.8             |
| 15  | Day-30 recheck                                 | [Recheck](png/Recheck.png)       | §4.9             |
| 16  | Grand test: timed paper and palette            | [Paper](png/Paper.png)           | §7.1             |
| 17  | Mark sheet: calendar                           | [Calendar](png/Calendar.png)     | §4.10            |
| 18  | Signed out partway through a set               | [Unsaved](png/Unsaved.png)       | §4.11            |

Screens 6 and 16 depend on the server-graded timed mock, which is switched off in the app today. The "Saved" source and the streak are left out pending the owner's decisions D5 and D3.
