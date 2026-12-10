# B063-FMT-I: Forensic Medicine, 3-images

Jobs: FMT-I022, FMT-I023, FMT-I024, FMT-I025. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B063-FMT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B063-FMT-I
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-I022: TOPIC "Legal procedure: BNS, BNSS, BSA and courts", COUNT 10
  - FILE FMT-I023: TOPIC "Medical ethics, consent and negligence", COUNT 10
  - FILE FMT-I024: TOPIC "Identification: age, sex, fingerprints, DNA", COUNT 10
  - FILE FMT-I025: TOPIC "Death and postmortem changes", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
 "topic": "<the job's TOPIC, copied exactly>",
 "concept": "the concept or diagnosis the image shows",
 "modality": "X-ray | CT | MRI | ultrasound | clinical photo | fundus | histology | gross specimen | ECG | instrument | diagram | other",
 "source_page": "the page that shows the image and its licence (the Commons file page or the article page)",
 "image_url": "direct link to the image file, else the same as source_page",
 "license": "exact licence as the page states it, e.g. CC BY-SA 4.0",
 "author": "author or creator exactly as credited",
 "what_it_shows": "plain description of the image, including view or stain",
 "key_findings": ["each visible feature a student must recognise, and where it is in the image"],
 "diagnosis": "what the image demonstrates",
 "differentials": ["look-alike diagnoses and the visible feature that rules each out"],
 "quality": "good | fair: whether the finding is clear without labels"}

RULES
- Every link must be a page you opened in this task. Never invent a URL.
- Copy the licence and author exactly. If the page shows no licence, skip the image.
- Prefer images without text labels that give the answer away; if labels are burned in, say so in what_it_shows.

HOW TO RUN THIS TASK
This is a long task. Work through the jobs in order, one job at a time, and do not stop to ask me questions; make sensible choices and note them in the summary.
For each job:
  a. Plan. List the classic visual findings of the topic and pick COUNT different ones before searching.
  b. Research. For each item open at least two independent sources where you can, and cross-check numbers, doses and cut-offs between them. If sources disagree, use the most authoritative and current one and mention the disagreement in "traps".
  c. Write the JSONL lines for the job.
  d. Check the job before moving on: the right number of lines; every field present; fact counts within the limits; every source_url is a page you opened in this task; no banned source; no item repeated anywhere in this batch; every quote really appears on its page.
When all jobs are done, check the whole batch once more for duplicates.

OUTPUT
1. Create one downloadable file named B063-FMT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B063-FMT-I-part2.jsonl (then part3 and so on).
```
