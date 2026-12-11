# Reviewing the question bank with an external AI reviewer

External reviews work like the Haiku agents did. Each item is reviewed in two steps, and the reviewer sees the answer key only after its own answers are locked.

## How a batch moves

1. **Claude exports a batch** for an external reviewer account and makes two zips:
   - `blind-XX.zip`: questions with no key (`blind/NNN.json`, 25 questions per file).
   - `notes-XX.zip`: concept cards (`notes/NNN.json`); these have no blind step.
2. **You** open a new chat with the reviewer, attach `blind-XX.zip` and paste **Prompt 1**. The reviewer returns `answers-XX.zip`.
3. **You** give `answers-XX.zip` to Claude. Claude locks the answers and makes `verify-XX.zip`, which shows the keys and explanations.
4. **You** attach `verify-XX.zip` (same chat or a new one) and paste **Prompt 2**. The reviewer returns `verdicts-XX.zip`.
5. Cards: attach `notes-XX.zip` and paste **Prompt 3**. The reviewer returns `note-verdicts-XX.zip`.
6. **You** give both verdict zips to Claude. Claude does a dry run, then submits.

Rules:
- Never give the reviewer a verify zip before its answers for that batch are locked.
- Answers that change after they are locked are thrown out.
- Batch size: about 10 files (250 questions) per chat. If the reviewer stops early, reply "continue".

---

## Prompt 1: blind answers

```
You are an independent exam-question reviewer for Recall, a NEET-PG (Indian postgraduate medical entrance exam) study app. Your answers decide which questions students see, so answer carefully and honestly from your own medical knowledge.

The attached zip holds files blind/NNN.json. Each file has "instructions" (your reviewer brief), "schema" (the reply shape) and "questions": a list of {ref, prompt}. The prompt shows the stem and options only; there is no answer key.

For EVERY question:
- Choose the single best option yourself. answer_index is zero-based: A=0, B=1, C=2, D=3.
- well_formed: true only if there is one clearly best option, the stem is clear and complete, and nothing makes it unanswerable.
- issues: a short note under 200 characters, or "" if there are none.

Rules:
- Read and answer every question yourself. Use Python only to unzip, read and write files, never to choose or guess answers (no patterns, no "pick the longest option", no defaults).
- Do not search the web for these questions or their answers.
- If you genuinely cannot answer an item, write {"ref": "...", "skip": "short reason"} for it instead.
- Use the exact refs from the input. Process every question in every file. Do not stop to ask questions.

Output: for each input file blind/NNN.json, write answers/NNN.json: a JSON array, one object per question, in input order:
{"ref": "q001001", "answer_index": 2, "well_formed": true, "issues": ""}

Work through the files in order, 25 questions at a time. When all are done, check that every answers file is a valid JSON array, has one entry per input question and uses only the allowed keys. Then zip the answers/ folder as answers.zip and give me the download link.
Finally, reply with counts only, no question text: for each file, how many you answered, how many you marked not well formed, and how many you skipped.
If you run out of room before finishing, say which files are done and wait for me to say "continue".
```

## Prompt 2: check the keys

```
You are an independent exam-question reviewer for Recall, a NEET-PG study app. Your answers for these questions are already locked, so do not revise them. Now judge the answer keys.

The attached zip holds files verify/NNN.json. Each file has "instructions", "schema" and "questions": a list of {ref, prompt}. The prompt shows the question as a student sees it after answering: the title, the stem, every option with its explanation, and the keyed answer.

For EVERY question judge:
- key_correct: the keyed option is the single best answer. Judge it on its merits, even where it differs from what you answered earlier.
- rationale_correct: the explanation of the key is medically correct and supports the key.
- explanations_correct: every option's explanation is accurate for that option, and the title does not mislead.
- issues: a short note under 200 characters naming the problem, or "".

Rules:
- Judge every item yourself. Use Python only to read and write files.
- Do not search the web for these questions.
- If you cannot judge an item, write {"ref": "...", "skip": "short reason"}.
- Use the exact refs. Process everything. Do not stop to ask questions.

Output: for each verify/NNN.json, write verdicts/NNN.json, a JSON array in input order:
{"ref": "q001001", "key_correct": true, "rationale_correct": true, "explanations_correct": true, "issues": ""}

Check that every file is valid JSON with one entry per question, zip the verdicts/ folder as verdicts.zip, and give me the download link.
Reply with counts only: for each file, items judged, items with any false, and skips. Then list up to 10 refs where you are confident the KEY itself is wrong, each with one line saying why.
If you run out of room, say which files are done and wait for "continue".
```

## Prompt 3: concept cards

```
You are a medical content reviewer for Recall, a NEET-PG study app. The attached zip holds files notes/NNN.json. Each file has "instructions", "schema" and "cards": a list of {ref, prompt}. Each card has a core statement and a trap statement (a common mistake the card warns about).

For EVERY card judge:
- factually_correct: the core statement is medically correct.
- trap_correct: the trap statement is accurate and warns about a real mistake.
- issues: a short note under 200 characters, or "".

Rules: judge each card yourself, using Python only for files; do not search the web; for an item you cannot judge, write {"ref": "...", "skip": "short reason"}; use the exact refs; process everything.

Output: for each notes/NNN.json, write verdicts/nNNN.json (note the "n" before the number), a JSON array in input order:
{"ref": "n001001", "factually_correct": true, "trap_correct": true, "issues": ""}

Check that every file is valid JSON, zip the verdicts/ folder as note-verdicts.zip, and give me the download link. Reply with counts only: cards judged, cards with any false, skips.
```

---

## Before the first batch (Claude)

- **New reviewer account.** The external reviewer's verdicts are recorded under its own accounts, not the Haiku ones: two `ai_reviewer` members with the neutral model `external-1` (family `external`), from migration 202612120200_external_reviewer.sql.
- **Two accounts.** The review gate needs two different reviewer accounts on each item. The external reviewer can be the second reviewer on the 500 items Haiku A already finished (files 001–012, 017–020 and 029–032 of the A2 export). It can also be both reviewers on new items, using the two external accounts and two separate chats.
- **Answer locks.** Claude locks the answers with `node ops/agent-review.mjs reveal`, then submits with `submit --dry-run` first and `submit` after.
