# Reflex: public practice and the daily quiz

- **Product:** Reflex (`reflex`)
- **Date:** 2026-12-13
- **App version:** not applicable (public website, logged out)
- **Platform:** web, phone viewport (390 × 844) in headless Chromium
- **Features tagged:** `answering`, `explanation`, `custom-modules`, `no-signup`, `grand-tests`, `paywall`
- **Access:** robots.txt allows every path except `/checkout`. No account was used, and nothing behind a sign-in was opened.
- **Captures:** walked by hand in a session browser, not through the pipeline, so there is no `store:` hash. The screenshots stay on the session's machine.

## Steps observed

1. **Question bank landing** (`/practice`)
   - Role: an SEO landing page that is also a working question list.
   - What the student taps: a subject, or straight into a question below the heading.
   - What changes: nothing gates the first question. Subjects link to chapter pages.
2. **Chapter page** (`/practice/anatomy/upper-limb`)
   - Role: every question in the chapter on one long page. This chapter has 7 questions.
   - Each card shows:
     - the question number, a topic label and a difficulty badge (Easy, Medium or Hard);
     - the stem;
     - four lettered options.
   - What the student taps: an option.
   - What changes: the card grades at once, with no Check step:
     - the chosen option turns red with a cross;
     - the correct one turns green with a tick;
     - the other two fade;
     - an "Explanation" panel opens inside the same card.

     The next question sits directly below, so the student scrolls to continue.
3. **Filters** (a floating "Filters" button that opens a bottom sheet)
   - Subject, with a count per subject (50 each in the free set).
   - Difficulty, with each level defined by how many students answer correctly: over 70% is Easy, 50 to 70% is Medium, under 50% is Hard.
   - Chapter, with a count each.
4. **Persistent upsell**
   - A sticky bottom bar reads "Practising free? Get 12K+ MCQs that actually repeat", with a "Start free trial" button.
   - Partway down the page, an inline offer card has a countdown timer and a coupon.
   - The header has "Plans" and "Start 3-day trial".
5. **Daily quiz** (`/quizzes/trocar` leading to `/quiz-test?type=TROCAR`)
   - Role: one fixed quiz a day for everyone, in a "real exam interface" with a question palette, mark-for-review and a live timer. It's a single attempt, scored on submit, and top scorers win a plan. A calendar shows which subject runs on which day.
   - What changes: the student enters their details to begin. At the time of the visit no quiz was live: the page said so and offered a coupon instead.

## What works

- **Zero friction to the first question.** The answer and the explanation are a single tap, with no account.
- **Grading and the explanation stay inside the card.** The student never leaves the list, and right and wrong use colour plus an icon, not colour alone.
- **Difficulty is defined by real answer rates,** and the definition is printed in the filter sheet.
- **The filter sheet is phone-friendly.** It slides up from the bottom, with counts beside every choice.
- **The daily quiz is a ritual.** A calendar, a streak and a shared leaderboard give students a reason to come back each day.

## Where a student would hesitate

- **Nothing remembers what they did.** Logged out, there is no record of which questions they missed and no way to see them again.
- **No confidence step.** A lucky guess and a sure answer look the same.
- **Three upsells compete on every screen:** the sticky bar, the countdown card and the header buttons. The sticky bar also covers the bottom of the current question on a phone.
- **A long page of answered cards gets hard to scan,** with no "next unanswered" jump.
- **The daily quiz can be dark.** When none is live, the main call to action leads to a coupon.

## What Recall could borrow

| Pattern | Recall's version |
| --- | --- |
| Difficulty from real answer rates, with the rule printed | Show "Hard: under 50% of students get this right" once Recall has enough attempts per question. Until then, show no badge rather than a made-up one. |
| Filter bottom sheet with counts | Use it for the bank's subject and chapter filters on phones. |
| Explanation inside the answered card | Recall already reveals in place. Keep the explanation in the same view on every screen. |
| A daily shared quiz with a calendar | **A daily set from today's due list,** not a contest: the same ritual, built on the forecast. A shared leaderboard is optional and later. |
| Immediate grading on tap | **Don't copy it.** Recall's explicit Check step and Sure/Unsure/Guess row are what make confidence data possible. |
