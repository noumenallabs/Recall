# ChatGPT sourcing: 10,000 questions

This folder is the kit for the ChatGPT share of the question bank: **10,000 new questions** out of the 30,000 target.
ChatGPT gathers research notes with sources. Recall turns them into original questions, checks them and reviews them with AI.
ChatGPT never writes the questions, and nothing from coaching apps, question banks or past-paper collections is used.

## What's here

| File                     | What it is                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `worklist.csv`           | 390 numbered jobs (one per ChatGPT answer), in the order to do them.                     |
| `prompts/1-research.md`  | Prompt 1: research 15 new concepts in a topic.                                           |
| `prompts/2-deepen.md`    | Prompt 2: go deeper on up to 10 concepts we already have.                                |
| `prompts/3-images.md`    | Prompt 3: find 10 licensed images for a topic.                                           |
| `prompts/4-long-run.md`  | **Long-run tasks (recommended):** how to run a batch of 4 jobs in one ChatGPT agent run. |
| `batches/`               | 110 ready-to-paste long-run tasks and `index.csv`, built by `build-batches.py`.          |
| `received/`              | Files you have sent back. Their concepts are skipped by later batches.                   |
| `existing/<subject>.txt` | Concepts already in the bank, pasted into prompt 1 so ChatGPT skips them.                |
| `build-worklist.py`      | Rebuilds the work list from the live bank (run when the bank changes).                   |

## The 10,000

| Subject           | Questions  | Jobs    | Image questions |
| ----------------- | ---------- | ------- | --------------- |
| Anatomy           | 1,527      | 58      | 150             |
| Biochemistry      | 1,033      | 30      | 0               |
| Pediatrics        | 1,024      | 32      | 30              |
| Ophthalmology     | 872        | 40      | 150             |
| ENT               | 862        | 30      | 60              |
| Forensic Medicine | 827        | 32      | 80              |
| Radiology         | 689        | 48      | 250             |
| Psychiatry        | 647        | 17      | 0               |
| Anaesthesia       | 643        | 17      | 0               |
| Physiology        | 631        | 18      | 0               |
| Orthopaedics      | 625        | 27      | 80              |
| Dermatology       | 620        | 41      | 200             |
| **Total**         | **10,000** | **390** | **1,000**       |

How the numbers work: one concept's notes give about 4 questions, and about 30% of notes fail the checks, so each research job (15 concepts) is worth about 42 questions, each deepen job (10 concepts) about 28, and each image job (10 images) about 7.
At 3 jobs a day, the 390 jobs take about 4 months; at 5 a day, about 11 weeks.

## Fastest way: long-run batches

Use `batches/` and follow `prompts/4-long-run.md`: each batch is one long ChatGPT agent run that does 4 jobs and returns one file. The one-job prompts below still work for single jobs or retries.

## How to do one job

1. Take the next `todo` row in `worklist.csv`. Its `file` column (for example `RAD-R001`) is the job's name.
2. Open the prompt named in the `prompt` column, copy it into ChatGPT with **web search on**, and fill in the lines at the top from the row:
   - prompt 1: FILE, SUBJECT, TOPIC, COUNT, and the subject's list from `existing/`;
   - prompt 2: FILE, SUBJECT and the row's concepts (one per line);
   - prompt 3: FILE, SUBJECT, TOPIC, COUNT.
3. A topic with several parts (`part` = `1 of 3` and so on): run them in the **same chat**, sending "Next 15 for the same topic, no repeats." for each part, and save each part under its own file name.
4. Save ChatGPT's answer as a text file named after the job, for example `RAD-R001.jsonl` (`.txt` is fine too).
5. Send the files to Claude in chat. Several at once is fine.

## What happens to your files

1. **Format check** (`node scripts/check-sourcing.mjs <files>`): every line is valid, has all fields, has enough facts, every fact has a source, no banned sources (coaching apps, question banks, Radiopaedia, DermNet, quiz sites), no repeats, no concepts we already have (prompt 1), and only CC0, public-domain, CC BY or CC BY-SA images. You get an OK or a list of what to fix.
2. **Source check**: each link must open and support its claim. Facts that fail are dropped.
3. **Questions**: Recall writes original questions from the facts, in the bank's format, with a reason for every option and the source cited.
4. **Review**: blind solve (the reviewer answers without seeing the key; a disagreement rejects the question), originality check against known question banks, then the two-AI review gate. Only approved questions are released.
5. The job's row is marked done, and the approved count per subject is reported.

## Order of work

1. Start with one Radiology research job (`RAD-R001`) and send it, so the prompt can be tuned before you scale up.
2. Then the near-empty subjects: Radiology, Psychiatry, Anaesthesia, Dermatology, ENT, Ophthalmology, Forensic Medicine.
3. Then Orthopaedics, Pediatrics, Biochemistry, Anatomy and Physiology.
4. Mix in image jobs (`-I` rows) as you go; they need the most care with licences.
