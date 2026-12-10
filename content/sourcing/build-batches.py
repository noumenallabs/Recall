#!/usr/bin/env python3
"""Builds ready-to-paste long-run ChatGPT tasks from worklist.csv.

Each batch is one long ChatGPT run (agent mode or a long chat) that does several
work-list jobs of the same subject and prompt type in one go and returns one
JSONL file. Run from anywhere:  python3 content/sourcing/build-batches.py
Writes content/sourcing/batches/<BATCH>.md and content/sourcing/batches/index.csv.
"""
import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "batches"
JOBS_PER_BATCH = {"1-research": 4, "2-deepen": 4, "3-images": 4}
KIND = {"1-research": "R", "2-deepen": "D", "3-images": "I"}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


SOURCES = """SOURCES
Use web search and open every page you cite. Prefer, in this order:
1. Indian government and statutory bodies: MoHFW, NHM, ICMR, NTEP, NACO, UIP, NVBDCP, NBEMS, NMC, AERB, FSSAI, India Code (indiacode.nic.in) for law.
2. WHO, CDC and other national public-health agencies.
3. Open-access journal articles (PubMed Central, Europe PMC, BMC, PLOS, Cureus, Frontiers, MDPI).
4. Open textbooks (OpenStax, LibreTexts) and professional society guidelines (ICMR, ESC, ADA, KDIGO, GOLD, GINA, RCOG, FOGSI, IAP, ISA, IADVL and similar).
5. Wikipedia only when nothing above covers the fact, and never as the only source of a concept.
Avoid NCBI Bookshelf (ncbi.nlm.nih.gov/books) when an equal source exists: our link checker cannot open it.

NEVER USE
Coaching apps and question banks (Marrow, PrepLadder, DAMS, Cerebellum, eGurukul, Medicoholic and similar), past-paper or "recall" collections, MCQ or quiz sites, Telegram, Scribd, SlideShare, Course Hero, PDF compilations of notes, Radiopaedia, DermNet, EyeRounds, Pinterest, Google Images.
Do not copy sentences. Write every claim in your own words. The only verbatim text allowed is the short "quote" field described below.

CURRENT VERSIONS
India-specific law and programmes must be current: BNS, BNSS and BSA replaced IPC, CrPC and the Indian Evidence Act on 1 July 2024; use current national programme names, schedules and targets. When a guideline changed in the last 5 years, say what changed in "recent_change"."""

FACT = """{"claim": "one testable fact, in your own words", "quote": "up to 25 words copied exactly from the page that support the claim", "source_url": "https://...", "source_title": "...", "source_type": "guideline | government | journal | textbook | society | encyclopedia"}"""

RUN = """HOW TO RUN THIS TASK
This is a long task. Work through the jobs in order, one job at a time, and do not stop to ask me questions; make sensible choices and note them in the summary.
For each job:
  a. Plan. {plan}
  b. Research. For each item open at least two independent sources where you can, and cross-check numbers, doses and cut-offs between them. If sources disagree, use the most authoritative and current one and mention the disagreement in "traps".
  c. Write the JSONL lines for the job.
  d. Check the job before moving on: the right number of lines; every field present; fact counts within the limits; every source_url is a page you opened in this task; no banned source; no item repeated anywhere in this batch; every quote really appears on its page.
When all jobs are done, check the whole batch once more for duplicates.

OUTPUT
1. Create one downloadable file named {batch}.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named {batch}-part2.jsonl (then part3 and so on)."""


RESEARCH = """You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: {batch}
SUBJECT: {subject}
JOBS (do all of them, in this order):
{jobs}

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
{existing}

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{{"file": "<the job's FILE>",
 "subject": "{subject}",
 "topic": "<the job's TOPIC, copied exactly>",
 "subtopic": "a narrower heading inside the topic",
 "concept": "short, standard name of the concept",
 "why_tested": "one sentence: why the exam asks about it",
 "yield": "high | medium | low",
 "facts": [{fact}],
 "clinical_angle": "a typical patient presentation or exam scenario where this concept decides the answer (a description, not a question)",
 "numbers": ["exam-relevant values, doses, cut-offs, stages or classifications, each with its unit"],
 "confused_with": [{{"concept": "what students mix it up with", "difference": "the one feature that tells them apart"}}],
 "traps": ["a common mistake, and what is actually true"],
 "recent_change": "what changed in the guideline or law and when, with the source title, or an empty string",
 "image_idea": "an image type that could test this (X-ray, specimen, fundus photo, instrument, ECG, etc.), or an empty string"}}

LIMITS
- 5 to 8 facts per concept, each one clear, checkable statement. At least two different websites across a concept's facts.
- 1 to 3 confused_with entries and 1 to 3 traps per concept.
- numbers may be an empty list when the concept has none.

{sources}

{run}"""

DEEPEN = """You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: {batch}
SUBJECT: {subject}
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
{jobs}

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{{"file": "<the job's FILE>",
 "subject": "{subject}",
 "concept": "<the concept exactly as listed>",
 "facts": [{fact}],
 "scenarios": ["a clinical or exam scenario where this concept decides the answer (a description, not a question)"],
 "comparisons": ["how it differs from the condition, drug or sign it is most often confused with"],
 "confused_with": [{{"concept": "what students mix it up with", "difference": "the one feature that tells them apart"}}],
 "numbers": ["exam-relevant values, doses, cut-offs, stages or classifications, each with its unit"],
 "traps": ["a common mistake, and what is actually true"],
 "recent_change": "what changed in the guideline or law and when, with the source title, or an empty string"}}

LIMITS
- 6 to 10 facts per concept, each beyond the basics and checkable. At least two different websites across a concept's facts.
- 2 to 4 scenarios, 1 to 3 comparisons, 1 to 3 traps per concept.

{sources}

{run}"""

IMAGES = """You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: {batch}
SUBJECT: {subject}
JOBS (do all of them, in this order):
{jobs}

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{{"file": "<the job's FILE>",
 "subject": "{subject}",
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
 "quality": "good | fair: whether the finding is clear without labels"}}

RULES
- Every link must be a page you opened in this task. Never invent a URL.
- Copy the licence and author exactly. If the page shows no licence, skip the image.
- Prefer images without text labels that give the answer away; if labels are burned in, say so in what_it_shows.

{run}"""


def jobs_text(rows, kind):
    out = []
    for r in rows:
        if kind == "D":
            concepts = "\n".join(f"     - {c.strip()}" for c in r["concepts"].split("|") if c.strip())
            out.append(f"  - FILE {r['file']}: {r['count']} concepts\n{concepts}")
        else:
            part = f", part {r['part']}" if r.get("part") and r["part"] != "1 of 1" else ""
            out.append(f"  - FILE {r['file']}: TOPIC \"{r['topic']}\"{part}, COUNT {r['count']}")
    return "\n".join(out)


def main():
    rows = [r for r in csv.DictReader(open(HERE / "worklist.csv", newline="")) if r["status"] == "todo"]
    received = {}
    for f in sorted((HERE / "received").glob("*.json*")):
        for line in f.read_text().splitlines():
            try:
                v = json.loads(line)
            except ValueError:
                continue
            if v.get("concept") and v.get("subject"):
                received.setdefault(v["subject"], []).append(v["concept"])
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("*.md"):
        old.unlink()
    groups = {}
    for r in rows:
        groups.setdefault((r["subject"], r["prompt"]), []).append(r)
    index = []
    n = 0
    for (subject, prompt), items in groups.items():
        size = JOBS_PER_BATCH[prompt]
        kind = KIND[prompt]
        for i in range(0, len(items), size):
            chunk = items[i:i + size]
            n += 1
            batch = f"B{n:03d}-{chunk[0]['file'].split('-')[0]}-{kind}"
            plan = {
                "R": "List more candidate concepts than COUNT, drop any already in our bank or used earlier in this batch, and keep the COUNT most exam-relevant.",
                "D": "Read the job's concept list and decide what a student who knows the basics still gets wrong about each.",
                "I": "List the classic visual findings of the topic and pick COUNT different ones before searching.",
            }[kind]
            run = RUN.format(plan=plan, batch=batch)
            existing = ""
            if kind == "R":
                path = HERE / "existing" / f"{slug(subject)}.txt"
                names = [l for l in path.read_text().splitlines() if l and not l.startswith("#")] if path.exists() else []
                names += [c for c in received.get(subject, []) if c not in names]
                existing = "\n".join(names) or "(none)"
            template = {"R": RESEARCH, "D": DEEPEN, "I": IMAGES}[kind]
            body = template.format(batch=batch, subject=subject, jobs=jobs_text(chunk, kind),
                                   existing=existing, fact=FACT, sources=SOURCES, run=run)
            est = sum(int(r["est_questions"] or 0) for r in chunk)
            head = (f"# {batch}: {subject}, {prompt}\n\n"
                    f"Jobs: {', '.join(r['file'] for r in chunk)}. About {est} questions once checked.\n"
                    f"Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.\n"
                    f"Save the file it returns as `{batch}.jsonl` and send it to Claude.\n\n")
            (OUT / f"{batch}.md").write_text(head + "```text\n" + body + "\n```\n")
            index.append({"batch": batch, "subject": subject, "prompt": prompt,
                          "files": " ".join(r["file"] for r in chunk), "est_questions": est, "status": "todo"})
    with open(OUT / "index.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(index[0]))
        w.writeheader()
        w.writerows(index)
    bundle(index)
    print(f"{len(index)} batches, {sum(i['est_questions'] for i in index)} questions estimated")


def bundle(index):
    """Writes ALL-PROMPTS.md: every batch in order, with a table of contents."""
    names = {"1-research": "New concepts", "2-deepen": "Go deeper", "3-images": "Images"}
    out = [f"# All ChatGPT prompts: {len(index)} long-run batches\n",
           "How to use: run them in order, one per new ChatGPT chat, in **Agent mode** (or a normal chat with web search on).",
           "Copy everything inside one box, paste, send, and save the file it returns under the batch name "
           "(for example `B001-RAD-R.jsonl`). Send the files to Claude.\n",
           "| # | Batch | Subject | Type | Jobs | Questions, about |", "|---|---|---|---|---|---|"]
    for i, r in enumerate(index, 1):
        out.append(f"| {i} | [{r['batch']}](#{r['batch'].lower()}) | {r['subject']} | {names[r['prompt']]} | "
                   f"{r['files'].replace(' ', ', ')} | {r['est_questions']} |")
    out.append("")
    for r in index:
        body = (OUT / f"{r['batch']}.md").read_text().split("\n", 1)[1].strip()
        out.append(f"## {r['batch']}\n\n{r['subject']}, {names[r['prompt']].lower()}.\n{body}\n")
    (HERE / "ALL-PROMPTS.md").write_text("\n".join(out))


if __name__ == "__main__":
    main()
