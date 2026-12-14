# Recall explainer: script and storyboard (draft 1)

For: new NEET-PG and INI-CET students, before or just after they press Start.
Goal: in about 72 seconds they know what Recall does and how a day works, then press Start my baseline.
Line it leaves behind (the landing page's own): NEET-PG and INI-CET practice that remembers what you miss.

Format: 1080 × 1920, 30 fps, H.264. Captions burned in and exported as .srt. Quiet music, no voiceover.
Look: Recall's light theme from app/globals.css, Source Serif 4 for headings and stems, Inter for UI,
Caveat 700 for the examiner's pen. Red only for marks lost, blue for wins and the one primary button.
No device frame: the app fills the screen under a caption band at the top.

Scene lengths below are what the viewer sees. Each cut is a 10-frame slide or fade, so the
sequences add up to about 75 s and the video lands at about 72 s.

| # | Time | On screen | Caption (big) | Small line | Pen marks and motion |
|---|------|-----------|---------------|------------|----------------------|
| 1 | 0:00–0:06 | A question (Anatomy, thoracic duct and chylothorax side). A finger picks "Left pleural cavity", taps Sure, then Check answer. | You were sure. | It was wrong. | The chosen option turns red; the right one ("Right pleural cavity") turns green with a tick. Red pen writes "Sure, but wrong" in the margin. |
| 2 | 0:06–0:13 | Landing, then the exam choice: NEET-PG or INI-CET. | Pick your exam. No email needed. | Your exam sets the marking. | Marking lines type in: NEET-PG +4 / −1, INI-CET +1 / −⅓. Blue circle on the chosen exam. |
| 3 | 0:13–0:20 | Baseline paper: 20-segment strip at the top, subject marks passing one by one. | First, a baseline. | 20 questions across the subjects. | Strip fills segment by segment; count runs 1/20 to 20/20. |
| 4 | 0:20–0:28 | The confidence row under a question: Sure, Unsure, Guess. | Say how sure you are. | Sure, but wrong becomes a trap. | Each button lights in turn; the red pen circles "Sure" next to a wrong answer. |
| 5 | 0:28–0:38 | A timeline of review gaps, then Home with "Today's paper 0/20". | Misses come back tomorrow. | What you knew comes back further apart. | Bars grow: wrong → 1 day; sure and right → 3, 8, 20 days. Then today's paper card slides up. |
| 6 | 0:38–0:46 | One trap card with its two answers. | A trap clears after two sure answers. | On different questions, a week apart. | Two blue ticks land seven days apart; red pen line is crossed off; blue pen writes "Cleared". |
| 7 | 0:46–0:53 | Log a miss: subject, then concept, then saved. | Took a grand test elsewhere? | Log the misses. They become traps. | Three taps, then the new trap drops into Home's trap count. |
| 8 | 0:53–1:03 | Mark sheet: subjects sorted weakest first. Then the day-30 card. | Weakest subjects first. | On day 30, your 20 baseline questions come back once. | Bars sort into order. Day-30 card shows baseline vs recheck as matched answers, with no score claim. |
| 9 | 1:03–1:08 | A question with its review chip. | Every question is checked before you see it. | Each one says how it was checked. | The "AI-reviewed · inspect" chip gets a blue underline. |
| 10 | 1:08–1:12 | End card: Recall wordmark, the line, Start my baseline, the address. | Recall | NEET-PG and INI-CET practice that remembers what you miss. | Blue circle on "remembers". Button holds still for the last second. |

## Facts each scene rests on (checked 14 Dec, main 27a79b5)

- Scene 1 question: AN05-Q1, released and approved (one AI review on record, answer key C, index 2). Stem and options are shown as released; only the question is used, no rationale text.
- Scene 2: landing button "Start my baseline", guest note "No email needed" (components/Landing.tsx). Marking from lib/calibration.mjs: NEET-PG +4 / −1, INI-CET +1 / −1/3.
- Scene 3: baseline serves up to 20 released questions, breadth across subjects first (README, start_diagnostic).
- Scene 5: intervals from traps.reschedule: wrong or Guess 1 day; Sure and right 3 days, then ×2.5 (3, 8, 20); Unsure and right 2 days, then ×1.5; cap 180. Daily paper is 20 (traps.daily_size).
- Scene 6: clearance rule: a Sure and right answer on a different question at least 7 days after an earlier Sure and right one.
- Scene 8: recheck asks the same questions again and compares matched answers only. Copy must not claim learning gains or exam readiness (MISSING-PIECES-SPEC rule 4).
- Scene 9: chip text from components/student/ReviewProvenance.tsx. No clinician has reviewed questions yet, so the video says "checked", never "doctor-reviewed".

## Left out on purpose

- Timed mock, Set Builder and question-set sizes: merged on 13–14 Dec, shown only once they are live in production.
- Streaks, numbers of questions in the bank, any accuracy figure: nothing invented, nothing that dates fast.

## Open for Hemanth

- Music: a short calm track (60–80 BPM) to sit under the captions, or none.
- Scene 1 question: keep AN05-Q1 or pick another released question.
