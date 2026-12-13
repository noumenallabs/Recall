# PrepLadder — Public Onboarding & Course Selection Funnel

- **Product:** PrepLadder (`prepladder`)
- **Date:** 2026-12-13
- **App version:** `199` (iOS App Store listing; public web pages crawled on 2026-12-13)
- **Platform:** Web (public static crawl, 10 pages read / 9 stored) & iOS App Store metadata
- **Features tagged:** `top-level`, `exam-choice`, `sign-up`, `paywall`, `subject-navigation`
- **Scope boundary:** Public web funnel and store listing only. The web app shell (`/app`) renders client-side and requires login; in-app QBank, answering, and revision flows are not captured here.

## Steps observed

1. **Landing & course gate** (`store:111e1cac15f4a632e3b890375ca637de8142f93087d745d8fb66be47b389d271`)
   - **Role:** Public homepage (`https://www.prepladder.com/`).
   - **What the student taps:** `Choose your course` (`Medical PG`, `FMGE`, `Super Speciality`, `Residency`, `MBBS 1st Prof`) or the header `Signup / Login` button (`top-level`, `exam-choice`, `sign-up`).
   - **What changes:** Selecting a course routes into a course-specific landing page instead of entering practice immediately (`no-signup` is not offered on the web funnel).

2. **NEET-PG course hub** (`store:a46357f8f69adc62eb29b285761f4409d86651c5022dff7044128845e07bfcda`)
   - **Role:** Medical PG product page (`https://www.prepladder.com/courses/medical-pg`).
   - **What the student taps:** Course-scoped top bar (`Subjects`, `Faculty`, `Blog`, `Plans`, `Signup / Login`) or `Install App` (`subject-navigation`, `paywall`).
   - **What changes:** Switches between marketing sections, faculty/subject previews, and subscription plans, or redirects mobile visitors to the app store.

3. **Filtered course directory** (`store:48b48bfdd29624500b209de7ec5174a999ae031aea5c29452681ced12200a4bb`)
   - **Role:** Course catalogue (`https://www.prepladder.com/courses`).
   - **What the student taps:** Segment and track filters (`Medical PG`, `FMGE`, `MBBS 1st Prof`, `SS Medicine`, `SS Surgery`, `ENT Residency`, `Psychiatry Residency`).
   - **What changes:** Narrows the catalogue to the selected exam track (`exam-choice`).

4. **Plans and payment screen** (`store:c2a3e7e4cb3381f932c547f5bc634cbc7b8f0564a66df520d757c73fe3951cba`)
   - **Role:** Subscription plans page (`https://www.prepladder.com/courses/medical-pg/plan`), auto-tagged `paywall`.
   - **What the student taps:** Plan tiers, sales/support contact links, or `Signup / Login` (`paywall`, `sign-up`).
   - **What changes:** Prompts account creation/sign-in and plan purchase before accessing the study environment.

5. **Web app entry shell** (`store:bc49dc2c57cde74d389524330357afe8ac3be79dd73b0167adb4df4449b56423`)
   - **Role:** Application entry (`https://www.prepladder.com/app`).
   - **What the student taps:** Lands on client-rendered `Home` shell.
   - **What changes:** Static HTML stops at the shell; signed-in app screens require browser rendering and an authenticated account.

## What works

- Exam-track segmentation is explicit up front (`Medical PG` vs `FMGE` vs `MBBS` vs `SS`), keeping NEET-PG/INI-CET navigation separate from adjacent exams.
- Course-scoped navigation (`Subjects`, `Faculty`, `Plans`) lets prospective students inspect subject coverage and pricing structure before installing the mobile app.

## Where a student would hesitate

- No guest or immediate first-question sample on the public web path: every entry action funnels toward `Signup / Login`, `Plans`, or `Install App`.
- Public course pages mix multiple exam segments (`FMGE`, `SS Medicine`, `SS Surgery` — `store:8a89aaac836ca809bb0a8052402cea65662830c6db8c6ff41f8e7015401a8ae1`, `store:c20a47749ef4c8bd22dfbef2b7a26d71b0cdfa5fdc8723c296423fbfbf93f11a`, `store:12febac0188ce39f6d254dd326837e7570bae4181f5301a53e917e0dc30b623d`) alongside NEET-PG marketing copy, adding steps before reaching actual question practice.
- As noted in `student-feedback/themes.csv` (`refunds`, `device-locks`), plan boundaries and multi-device limits create friction after sign-up.
