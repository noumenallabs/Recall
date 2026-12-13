# In-app screens from official App Store screenshots

- **Date:** 2026-12-13
- **Source:** the phone screenshots each company publishes on its Apple App Store listing. The links are in each product's `screenshotUrls` in the private store's `listings` table. There are 89 screenshots across 11 apps.
- **What they are:** marketing images chosen by each company, but every one shows a real in-app screen. They are the only legitimate view of logged-in screens without an account.
- **What they are not:** a full flow. Each app shows 6 to 10 screens, chosen to sell, so error states, empty states and the steps between screens are missing.
- **Committed:** these notes only, in our words. The images stay on the machine that downloaded them. Images on `is1-ssl.mzstatic.com` were fetched by script; that host is still `manual-only` in `source-registry/hosts.csv` (it was unreachable when first checked) and its decision was not changed.

## What each app shows

| App | Screens shown | Feature tags |
| --- | --- | --- |
| **Marrow** | revision video list by subject with a progress ring; grand-test analytics with a per-test bar chart and "repeated mistakes in your last 20 GTs" insight; custom module builder (number of questions, difficulty slider, source: all / QBank / bookmarked / grand-test questions); question player with an image; tests list split into grand, subject and mini tests with predicted rank | `rapid-revision`, `grand-tests`, `custom-modules`, `image-questions`, `rank`, `video` |
| **PrepLadder** | video player with bookmark, slides and notes; live-class tracker with a day counter and calendar; question player showing **the share of students who picked each option** and "58% got this correct"; audio explanation player; notes; mock-test list; summary charts; flashcards with "tap to reveal" and a 1-of-10 counter | `answering`, `explanation`, `audio-questions`, `grand-tests`, `high-yield`, `spaced-repetition` |
| **Pre-PG** | daily clinical test series with a start time and expiry per test; question player with correct and wrong marks; AI doubt helper; home with daily tests, flashcards due and a workout picker (pre-clinical, clinical, short); flashcards with a **six-step recall scale** from "no recollection" to "fully remember"; topic proficiency heatmap by subject; **a Revision tab with three queues**; exam countdown with daily activity rings and practice, revision and review-time goals | `spaced-repetition`, `weak-topic`, `planner`, `mistake-capture`, `ai-tutor` |
| **Kinase** | video questions; image bank and question bank by subject with progress; test series with previous-year papers; custom test builder (type, exam, count, difficulty, source including **incorrect**); flashcards with Again / Hard / Good / Easy and intervals; exam countdown planner with today's plan; study planner with a daily goal, streak, heatmap and activity calendar; home with streak, daily goal, bookmarks and **incorrect** tiles and question of the day; per-test analytics (answer split, marks, time per question, accuracy) | `custom-modules`, `wrong-module`, `spaced-repetition`, `planner`, `pyq`, `image-questions` |
| **Cerebellum** | home with stats, a daily progress tracker and resume learning; QBank overview with a badge tier, accuracy and "momentum" streak days; tests and analytics; grand-test analytics with rank, percentile, correct guesses, time taken and time per question; live classes; notes; video; custom module sources (all, QBank, previous year, grand test, bookmarked, **tagged**) | `grand-tests`, `rank`, `guess-handling`, `custom-modules`, `notes`, `video` |
| **DAMS** | home with quiz of the day; custom QBank by subject with previous-year sets; grand-test list with active, paused, missed and completed states; AI assistant chat; AI-written "golden points" summary; AI predictive test by subject; audio revision | `grand-tests`, `custom-modules`, `ai-tutor`, `rapid-revision` |
| **Reflex** | home with streaks and subjects showing questions done; question with an audio explanation and labelled diagram; feature list; custom test builder (mini grand test, grand test, custom; previous-year source filter); curated test series | `pyq`, `custom-modules`, `grand-tests`, `explanation` |
| **Oncourse AI** | AI study chat drawing diagrams; concept games; exam readiness by subject ("4 of 19 exam ready"); weekly study plan; question bank with explanation; flashcards by subject with daily review; videos; visual lessons; AI case "probe" | `ai-tutor`, `planner`, `spaced-repetition`, `weak-topic` |
| **DocTutorials** | live classes; videos with notes; mind maps; flashcards; QBank by subject with question counts | `video`, `notes`, `explanation` |
| **AMBOSS** | question with **highlighted key findings in the stem** and an "attending tip" hint; offline practice; image explanations; struck-through options; custom session builder (exam, systems, symptoms, discipline, folder) | `answering`, `explanation`, `offline`, `custom-modules` |
| **Physics Wallah** | screenshots downloaded but not yet reviewed | — |

## Patterns across apps

1. **Revision is split into named queues.** Pre-PG has three: recent mistakes from the last three days, held 24 hours before they return; bookmarks; and a deep revision drawn from every past attempt. Kinase and Cerebellum put "incorrect" and "bookmarked" next to each other on the home screen. Students are given a choice of *which* revision, not one opaque queue.
2. **Custom builders all ask the same four things:** how many questions, difficulty, which subjects, and *from where* (all, unattempted, incorrect, bookmarked, grand tests, previous years). Kinase, Marrow, Cerebellum, DAMS, Reflex and AMBOSS all have this.
3. **Percentages are shown after answering.** PrepLadder shows what share of students picked each option. Reflex and Kinase use answer rates for difficulty.
4. **There are daily goals, streaks and calendars everywhere.** Kinase, Pre-PG, Reflex and Cerebellum show a daily question goal, a streak, and an activity heatmap or calendar.
5. **Flashcards use graded recall.** Kinase uses Again / Hard / Good / Easy, with the next interval shown on each button. Pre-PG uses a six-step scale.
6. **Test analytics break marks down.** Cerebellum counts correct guesses. Kinase and Cerebellum show time per question. Marrow names topics you keep getting wrong across your last 20 grand tests.
7. **Readiness is shown by subject.** Oncourse says "4 of 19 subjects exam ready"; Pre-PG uses a heatmap.
8. **Stems are highlighted in the explanation.** AMBOSS marks the key findings in the question once it is answered.

## What Recall could borrow

| Pattern | Seen in | Recall's version | Note |
| --- | --- | --- | --- |
| Named revision queues | Pre-PG, Kinase | Split Today's revision into **Slipping** (the forecast), **Recent mistakes** (Recall already brings a miss back the next day) and **Confident misses**, and let the student pick one | Fits the core loop. The "confident miss" queue is one only Recall can build. |
| Custom builder "from where" | six apps | Add **from: unattempted, incorrect, guessed, confident misses, due soon** to the bank's practice builder | "Guessed" and "confident misses" are unique to Recall. |
| Share of students per option | PrepLadder | After Check, show what share picked each option, once a question has enough attempts | Wait for the data; never show made-up numbers. |
| Graded recall with the next interval on the button | Kinase | Show the next review date on the confidence buttons, for example "Sure: back in 9 days" | Makes the memory model visible, as the roadmap asks. |
| Daily goal and calendar | Kinase, Pre-PG | A daily goal on Today and a calendar on Progress | Keep it calm: no streak-loss alarms. |
| Readiness by subject | Oncourse, Pre-PG | A subject grid on Progress, coloured by the forecast rather than raw accuracy | Uses the subject marks already in the design system. |
| Correct guesses in test results | Cerebellum | Grand-test result split into marks lost to confident errors and marks won by guesses | Already in the roadmap for the timed section. |
| Highlighted stem findings | AMBOSS | Mark the two or three findings in the stem that decide the answer, after Check | Needs a reviewer to tag them, so it adds content cost. |
| Answer the instant you tap | Reflex web | **Don't copy it.** Keep Check and Sure/Unsure/Guess. | |
| Locked explanations, three upsells per screen | Kinase web, Reflex web | **Don't copy them.** | |

## Still not visible

Even with these screenshots, nobody has seen these flows end to end in any app:

- what happens straight after a wrong answer, beyond the reveal;
- how the revision queues choose and order questions;
- empty and finished states ("nothing due today");
- navigation between the screens shown.

Only a hands-on session with an account shows those.
