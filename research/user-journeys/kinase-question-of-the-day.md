# Kinase: question of the day

- **Product:** Kinase (`kinase`)
- **Date:** 2026-12-13
- **App version:** not applicable (public website, logged out)
- **Platform:** web, phone viewport (390 × 844) in headless Chromium
- **Features tagged:** `answering`, `explanation`, `no-signup`, `paywall`, `planner`
- **Access:**
  - robots.txt disallows `/questions`, `/question/`, `/test`, `/dashboard` and `/home`, and those were not opened.
  - `/question-of-the-day` is allowed.
  - `/flashcards` and `/exam-countdown` redirect to an "use the app" page.
- **Captures:** walked by hand in a session browser, not through the pipeline, so there is no `store:` hash.

## Steps observed

1. **Question of the day** (`/question-of-the-day`)
   - Role: one free question a day. It shows the date, a subject chip and a topic chip, then a clinical stem and four lettered options. Below it, "Last 30 days" lists earlier questions by date and subject, each on its own page.
   - What the student taps: an option. The page says "Tap an option to check your answer".
   - What changes:
     - the chosen option is marked "✗ Your answer" in red;
     - the correct option is marked "✓ Correct" in green;
     - a line names the correct letter and its text.

     The explanation shows as "Explanation locked", with a button to unlock it with a plan.
2. **Flashcards and the countdown planner**
   - Both are advertised on the homepage, but on the web each redirects to a page that tells the student to use the Android or iOS app.

## What works

- **One question a day is a small, clear promise,** and the 30-day archive by subject lets a student catch up.
- **The marks carry words as well as colour:** "Your answer" and "Correct" next to the options.
- **Date, subject and topic chips** tell the student what they are looking at before they read the stem.

## Where a student would hesitate

- **The explanation is locked.** The student learns *that* they were wrong but not *why*, which is the moment they most want the reason.
- **A floating chat button sits over the options** on a phone.
- **The planner and flashcards are advertised on the web but unavailable there.**

## What Recall could borrow

| Pattern | Recall's version |
| --- | --- |
| Words on the marks ("Your answer", "Correct") | Recall names the answer letters for screen readers. Show the same words visibly next to the options too. |
| Subject and topic chips above the stem | A quiet chip row on the question card, using the subject marks. |
| A 30-day archive of daily questions | Recall's activity history could list past daily sets by date, so a missed day can be caught up. |
| Locked explanations | **Don't copy it.** Recall's explanation is part of learning, not the paywall. |
