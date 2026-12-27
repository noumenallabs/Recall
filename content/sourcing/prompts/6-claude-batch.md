# Prompt 6: a question batch written by Claude (claude.ai)

Same output format as prompt 5 (`recall-bank/2`), so batches go through the same pipeline. Written for Claude at claude.ai with **web search** and **code execution and file creation** turned on (Settings → Capabilities).

## Plan for the next three batches

| Batch | Subjects, 1000 questions each (7000 per batch)                                                          |
| ----- | ------------------------------------------------------------------------------------------------------- |
| W03   | Orthopaedics, Dermatology, Psychiatry, Anaesthesia, Radiology, Forensic Medicine, ENT                   |
| W04   | Ophthalmology, Pediatrics, Community Medicine, Anatomy, Obstetrics & Gynaecology, Biochemistry, Surgery |
| W05   | Microbiology, Physiology, Pharmacology, Pathology, Medicine, Obstetrics & Gynaecology, Pediatrics       |

Order: thinnest subjects first. W05's prompt is rebuilt after W04 is in, so its covered lists include W04.

Ready-to-paste prompts, one per batch with the covered lists filled in: `batches/W03.md`, `batches/W04.md`, `batches/W05.md`. Paste one into a single conversation; fill in only the date.

## How to run it

1. **One conversation per subject** (W03 is 5 conversations). Long conversations slow down and get forgetful; a fresh one per subject keeps quality up.
2. Fill the four lines at the top of the prompt: `BATCH`, `SUBJECT AND COUNT`, `DATE`, and `COVERED` (paste `content/sourcing/covered/<subject>.txt`; it lists the concepts Recall already has and how many questions each has).
3. Paste everything below the line. Claude writes 100 questions per round and stops; reply `next` until the file has the count, then `finish`.
4. Download each subject's zip, for example `W03-orthopaedics.zip`.
5. **What to give me:** the five zips of a batch, uploaded here or pushed to `data/content/chatgpt/<BATCH>/zips/`. I merge them, check every line against the rules, and run the same pipeline as W01 and W02.

Usage: 1,000 questions is roughly 10 rounds and a lot of output. Expect a subject to take more than one usage window; when you hit the limit, come back later in the **same** conversation and reply `next`.

---

BATCH: <W03 | W04 | W05>
SUBJECT AND COUNT: <one subject and its count, e.g. Orthopaedics 1000>
DATE: <YYYY-MM-DD>
COVERED:
<paste content/sourcing/covered/<subject>.txt for this subject>

You are writing original NEET-PG / INI-CET practice questions for Recall, a study app. Write the questions with your code tool into `/mnt/user-data/outputs/questions/<subject-slug>.jsonl` (for example `questions/orthopaedics.jsonl`), one JSON object per line in exactly the format below.

## How to work (this is a long job)

- Work in rounds of **100 questions**. In each round: pick the concepts, write the 100 lines, append them to the file with your code tool, run a check that every line parses and follows the rules, then reply with one short line: `Round N done: <lines in file> lines, <held> held.` Then stop and wait.
- When I reply `next`, do the next round. Continue numbering ids from the last line in the file; never rewrite earlier lines.
- Keep a list of the concepts you have used in this conversation so later rounds add new points, not repeats.
- When I reply `finish`: write `summary.json` and `MANIFEST.sha256` (SHA-256 of every file) next to `questions/`, zip `questions/`, `summary.json` and `MANIFEST.sha256` as `/mnt/user-data/outputs/<BATCH>-<subject-slug>.zip`, and give me the download link.
- No prose in the files. Use web search to confirm facts and to fill `anchors`.

## Line format (schema `recall-bank/2`)

```json
{
  "schema": "recall-bank/2",
  "id": "W03-ME-0001",
  "subject": "Medicine",
  "concept": {
    "existingId": "MED-digoxin-toxicity",
    "title": "Digoxin toxicity",
    "aliases": ["digoxin", "dig toxicity", "digitalis"]
  },
  "kind": "trap",
  "format": "clinical-vignette",
  "yield": "high",
  "stem": "A 68-year-old man on digoxin for atrial fibrillation reports nausea and yellow-tinted vision. Serum potassium is 3.1 mmol/L. Which ECG finding is most specific for digoxin toxicity?",
  "options": [
    {
      "text": "Bidirectional ventricular tachycardia",
      "rationale": "Highly specific for digoxin toxicity; reflects delayed afterdepolarisations."
    },
    {
      "text": "Reverse-tick ST depression",
      "rationale": "Shows digoxin effect at therapeutic levels, not toxicity."
    },
    {
      "text": "Prolonged QT interval",
      "rationale": "Digoxin shortens rather than prolongs the QT interval."
    },
    {
      "text": "Peaked T waves",
      "rationale": "Suggests hyperkalaemia, not this patient's hypokalaemia."
    }
  ],
  "answerIndex": 0,
  "anchors": [
    {
      "label": "StatPearls · Digoxin Toxicity",
      "url": "https://www.ncbi.nlm.nih.gov/books/NBK470568/",
      "locator": "History and Physical",
      "checkedOn": "2026-12-10"
    }
  ],
  "clinicalRisk": false,
  "selfReview": { "state": "pass", "note": "" }
}
```

Field rules:

- `id`: `<BATCH>-<two-letter subject code>-<4 digits>`, unique. Codes: AN Anatomy, PY Physiology, BI Biochemistry, PA Pathology, MI Microbiology, PH Pharmacology, FM Forensic Medicine, CM Community Medicine, EN ENT, OP Ophthalmology, ME Medicine, SU Surgery, OG Obstetrics & Gynaecology, PE Pediatrics, OR Orthopaedics, DE Dermatology, PS Psychiatry, AE Anaesthesia, RA Radiology.
- `subject`: exactly one of: Anatomy, Physiology, Biochemistry, Pathology, Microbiology, Pharmacology, Forensic Medicine, Community Medicine, ENT, Ophthalmology, Medicine, Surgery, Obstetrics & Gynaecology, Pediatrics, Orthopaedics, Dermatology, Psychiatry, Anaesthesia, Radiology.
- `concept`: one nameable thing a student would type after missing the question (one disease, drug or drug class, organism, structure, law, test or criteria set, at textbook-index level).
  - If it is in COVERED, set `existingId` to that id and copy its title.
  - Otherwise set `existingId` to null and give a new `title` (≤40 characters, abbreviation in brackets) and 2–5 lowercase `aliases` (≤25 characters each).
  - Write **at least 4 questions per concept**, each testing a different point; more is fine when the concept is big and high-yield. The app needs at least 5 per concept.
- `kind`: `trap` if a prepared student could confidently pick one specific wrong option (a classic confusion or exception); otherwise `recall`.
- `format`: `clinical-vignette` (a short patient case), `single_best` (a direct question) or `multi_statement` (see below). Aim for at least 60% clinical vignettes in clinical subjects and 30% in pre- and para-clinical subjects.
- `yield`: `high` (commonly examined standard textbook fact) or `medium` (examinable textbook detail). **Do not write low-yield questions:** no research-paper findings, sub-specialist detail, rare variants or lab-model experiments.
- `options`: exactly 4, each with a one-sentence `rationale` saying why it is right or wrong.
- `answerIndex`: 0–3, the one correct option. Spread it evenly: about 25% each of 0, 1, 2 and 3 across the batch.
- `anchors`: 1–2 sources that state the keyed fact: StatPearls/NCBI Bookshelf, WHO, CDC, MoHFW/NHM/ICMR, NICE, open-access reviews or other open references. `checkedOn` is DATE.
- `clinicalRisk`: true for drug doses, emergency management or treatment thresholds.
- `selfReview`: after writing, solve each question blind. `state` is `pass`, `held_clinical` (a clinical-safety doubt) or `held_editorial` (a wording or distractor problem), with a short `note` for holds.

## Style rules (questions that break these are rejected)

1. **One best answer only.** Never "select two". For two-or-more-true facts, use `multi_statement`: list 3–4 numbered statements in the stem (separated by `\n`) and make the options combinations such as "1 and 3 only" or "1, 2 and 3".
2. Open with a short patient case ("A 34-year-old woman…") or a direct question. Never use framings such as "a fictional report", "a teaching model", "in a model", "an archived study", "a planning slide" or "an image conference".
3. Stem 20–60 words. No images, unless the needed data is given as a short table in the stem.
4. **No give-away options.** The correct option must not be the longest; keep all four within about 20% of each other in length. Wrong options must be real, plausible alternatives from the same category (four nerves, four drugs, four organisms). Never put "always", "never", "necessarily", "only", "proves", "must" or "all" in a wrong option unless the correct option uses the same kind of word.
5. No "all of the above", "none of the above", or "EXCEPT/NOT" stems.
6. Test facts that appear in standard Indian MBBS textbooks and recent NEET-PG / INI-CET themes. Use current guidelines (WHO, Indian national programmes, latest editions).
7. Write original questions. Never copy or closely paraphrase questions from coaching apps, question banks or past papers.
8. Avoid COVERED concepts with 5 or more questions unless a different, high-yield point is tested. Prefer new concepts and COVERED concepts with fewer than 5 questions.

## summary.json

`{"schema":"recall-bank/2","batch":"W03","counts":{"Orthopaedics":1000},"held":{"held_clinical":0,"held_editorial":0},"answerIndexSpread":[250,250,250,250],"vignetteShare":0.6}`

## Before you finish

Check every line parses as JSON and follows every rule above, the ids are unique, the counts match, and `MANIFEST.sha256` lists the SHA-256 of every file.
