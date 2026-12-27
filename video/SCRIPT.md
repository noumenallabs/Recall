# Recall explainer: script, draft 2

For students who are new to Recall. It walks through everything the app offers, in the order a new student meets it.

Draft 2, 14 Dec. Covers every student screen, in three versions. It replaces draft 1 (72 seconds, phone only), whose scenes are reused here.

## Format

| Version | Size               | Shows the app as it looks on                                                        |
| ------- | ------------------ | ----------------------------------------------------------------------------------- |
| Phone   | 1080 × 1920 (9:16) | a phone: bottom navigation, one column                                              |
| iPad    | 1440 × 1080 (4:3)  | an iPad held sideways: top navigation, question and answers side by side, key hints |
| Laptop  | 1920 × 1080 (16:9) | a laptop: the iPad layout with more room                                            |

- About 3 minutes at 30 fps. Same scenes and captions in all three; only the screen layout and caption placement change.
- An iPad held upright gets the phone layout, because the side-by-side view starts at 900 px wide and the top navigation at 960 px.
- Captions in Recall's type (Source Serif 4 headline, Inter line), no voiceover. Phone: captions at the top. iPad and laptop: captions in a band at the bottom.
- Screens are rebuilt in React from Recall's own styles and components, with clean sample data. Sample numbers appear on screen only, never in a caption.
- Colours: Recall's light palette as it is. Red only where marks are lost, blue for wins and the one main button. The examiner's pen (Caveat) marks traps in red and clearances in blue.

## Scenes

Each scene: the two caption lines, then what the screen shows.

**1. Hook** · 0:00–0:06
"You were sure." / "It was wrong."
A released anatomy question (AN05-Q1, thoracic duct). Sure is tapped, the wrong option turns red, the pen writes "Sure, but wrong" in the margin.

**2. Start** · 0:06–0:15
"Pick your exam and sitting month." / "No email needed. Your exam sets the marking."
Landing page, "Start my baseline", then Set up. NEET-PG shows +4 / −1, INI-CET +1 / −⅓.

**3. Baseline** · 0:15–0:23
"Start with a short baseline." / "One question per subject."
Baseline check running, the subject tag changing on each question.

**4. Home** · 0:23–0:33
"Home shows what's due today." / "Today's paper first, then your lists."
Home: Today's paper card with the main button, Your first week (four things that tick themselves off), Traps, Confident misses, Recent mistakes, The bank by subject.

**5. Today's paper** · 0:33–0:45
"Answer, then say how sure." / "Sure, Unsure or Guess."
Today's paper, 20 questions. iPad and laptop show the S, U, G and Enter key hints. A Sure answer that is wrong gets the red pen: trap.

**6. Spacing** · 0:45–0:55
"Misses come back tomorrow." / "What you knew comes back further apart."
Gaps of 1, 3, 8 and 20 days drawn as bars. Small line under it: "Extra practice never moves tomorrow's reviews earlier."

**7. My tests** · 0:55–1:07
"Every trap has its own page." / "It clears after two sure answers, a week apart."
My tests list, then one concept's clearance page: why it was missed (Didn't know, Mixed it up, Misread, Fell for a trap) and each later answer. The blue pen writes "Cleared".

**8. Study** · 1:07–1:17
"Read the trap, then answer." / "Get it right and it's off your list."
A study card: the core line, "The trap" box, then a question on it. Ends on "Cleared. Off your list."

**9. Sure but wrong** · 1:17–1:23
"Sure but wrong has its own list." / "A question stays there until you get it right."
The Sure but wrong screen asking one of them again.

**10. Log a grand test** · 1:23–1:37
"Took a grand test elsewhere?" / "Log the misses. They become traps."
Log a miss, then the GT receipt: mistakes logged, rate against the last GT, chips by subject, how many are ready to study now.

**11. Questions** · 1:37–1:49
"Every released question, by subject." / "Weakest subjects first. Search any concept."
Questions screen with its filters (All, To fix, Started, New) and search, then one subject's page with its coverage bar.

**12. Build a set** · 1:49–1:59
"Build your own set." / "Choose sources, subjects and difficulty."
Set Builder: sources (Unseen, Wrong, Guessed right, Sure but wrong, Due this week, Saved), difficulty, checkpoint every 10, 20 or 50. Start practice, then a checkpoint.

**13. Hunt** · 1:59–2:06
"Five questions from one subject." / "Sure-but-wrong answers can join your traps."
Hunt opens on the weakest subject. Ends on "Add to my traps". Small line: "Hunt answers don't count toward clearing."

**14. Timed mock** · 2:06–2:24
"Sit a timed mock." / "Each section locks when you submit it."
Pick NEET-PG (up to 180 questions, 5 sections) or INI-CET (up to 200, 4 sections). Clock running, section palette, "Lock & continue". Then the results, "Where the marks went": by confidence, Sure but wrong, guessing against break-even. Ends on "Practise the Sure misses".

**15. Mark sheet and recheck** · 2:24–2:36
"Your mark sheet, subject by subject." / "On day 30, your baseline questions come back once."
Mark sheet, then the Day-30 recheck comparing matched answers.

**16. Checked questions** · 2:36–2:46
"Every question is checked before you see it." / "Report one if it looks wrong."
The review chip on a question, the report sheet, then Your question reports: Received, With a reviewer, Fixed or no change.

**17. Settings** · 2:46–2:54
"Your data stays yours." / "Download it or delete it at any time."
Settings: exam, Show marks lost, Download my study history, Delete everything, How Recall works.

**18. End card** · 2:54–3:00
"Recall" / "NEET-PG and INI-CET practice that remembers what you miss." / Start my baseline.

## Facts each scene rests on (checked 14 Dec, main 27a79b5)

- 1: AN05-Q1 is released and approved, with one AI review on record; answer key C. Only the question is shown.
- 2: "Start my baseline", "No email needed" (Landing). Marking from lib/calibration.mjs.
- 3: Home copy: "One question per subject. Today's paper starts after this."
- 4: Today.tsx section titles; "Four things worth doing this week, in any order. Each one ticks itself off."
- 5: daily paper is 20 (traps.daily_size). Key hints S, U, G and Enter show at 900 px and wider (ConfidenceStrip, QuizFlow).
- 6: traps.reschedule: wrong or Guess 1 day; Sure and right 3 days, then ×2.5 (3, 8, 20); Unsure and right 2, then ×1.5; cap 180. Extra-practice line is Home's own copy.
- 7: clearance needs a Sure and right answer on a different question at least 7 days after an earlier one. Reason labels from traps/[concept].
- 8: StudyFlow: "The trap", "Cleared. Off your list."
- 9: blind page: "When you answer a question sure and get it wrong, it appears here until you get it right."
- 10: ReceiptView: rate against the previous GT, by subject, ready now.
- 11: bank page: every released question, by subject, no cap, no cool-down; filter labels from BankFilterList.
- 12: SetBuilder source and difficulty labels; checkpoint 10, 20 or 50 (#76).
- 13: HuntFlow: "Five questions from one subject." Hunt answers don't count to clear (traps/[concept] label).
- 14: ServerMockFlow: NEET-PG up to 180 questions, 5 sections, +4/−1, break-even 20%; INI-CET up to 200, 4 sections, +1/−⅓, break-even 25%. Sections lock (MockExamFlow, guide caption). Mock review button "Practise the Sure misses".
- 15: recheck asks the same questions and compares matched answers only. No learning-gain or readiness claims.
- 16: ReviewProvenance chip text. No clinician has reviewed questions yet, so the video says "checked", never "doctor-reviewed". Report statuses from settings/reports.
- 17: SettingsForm labels.

## Not in this draft

- Look-alike comparison: the live database has 0 released comparison cards today, so no student can open one. It goes in as a 6-second scene after Study once the first one is released.
- Streaks, bank size, accuracy figures: nothing invented, nothing that dates fast.

## Open for Hemanth

- Timed mock, the Set Builder, the side-by-side layout and the key hints arrived in #75 and #76. They should be live in production before the video goes out.
- Music: a calm track (60–80 BPM) under the captions, or none.
- Scene 1 question: keep AN05-Q1 or pick another released question.
