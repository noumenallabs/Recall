# B097-ANT-D: Anatomy, 2-deepen

Jobs: ANT-D032, ANT-D033, ANT-D034, ANT-D035. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B097-ANT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B097-ANT-D
SUBJECT: Anatomy
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ANT-D032: 10 concepts
     - Brain vesicles
     - Calot's triangle
     - Carotid sheath
     - Colonic watershed
     - Erb's palsy (upper trunk)
     - Glossopharyngeal nerve
     - Horseshoe kidney
     - Klumpke palsy (lower trunk)
     - Knee joint
     - Lateral medullary syndrome
  - FILE ANT-D033: 10 concepts
     - Layers of the sole
     - Long thoracic nerve injury
     - Retroperitoneal organs
     - Rotator cuff
     - Thalamus and optic radiation
     - Thumb: snuffbox and CMC joint
     - Trendelenburg sign
     - Trochlear nerve (CN IV)
     - Tympanic membrane and middle ear
     - Bronchopulmonary segments
  - FILE ANT-D034: 10 concepts
     - Coronary artery dominance
     - Danger spaces and triangles of head
     - External laryngeal nerve
     - Great saphenous vein
     - Lesser sac (omental bursa)
     - Oculomotor nerve palsy
     - Palm: arches and fascial spaces
     - Popliteal fossa
     - Recurrent laryngeal nerve
     - Spinal cord: termination and supply
  - FILE ANT-D035: 10 concepts
     - Syringomyelia
     - Urogenital embryology
     - Adductor canal and obturator nerve
     - Axillary lymph node levels
     - Brachial plexus branches
     - Cartilage types
     - Cavernous sinus
     - Diaphragm: openings and thoracic duct
     - Femoral triangle
     - Heart: chambers and sinuses

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
 "concept": "<the concept exactly as listed>",
 "facts": [{"claim": "one testable fact, in your own words", "quote": "up to 25 words copied exactly from the page that support the claim", "source_url": "https://...", "source_title": "...", "source_type": "guideline | government | journal | textbook | society | encyclopedia"}],
 "scenarios": ["a clinical or exam scenario where this concept decides the answer (a description, not a question)"],
 "comparisons": ["how it differs from the condition, drug or sign it is most often confused with"],
 "confused_with": [{"concept": "what students mix it up with", "difference": "the one feature that tells them apart"}],
 "numbers": ["exam-relevant values, doses, cut-offs, stages or classifications, each with its unit"],
 "traps": ["a common mistake, and what is actually true"],
 "recent_change": "what changed in the guideline or law and when, with the source title, or an empty string"}

LIMITS
- 6 to 10 facts per concept, each beyond the basics and checkable. At least two different websites across a concept's facts.
- 2 to 4 scenarios, 1 to 3 comparisons, 1 to 3 traps per concept.

SOURCES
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
India-specific law and programmes must be current: BNS, BNSS and BSA replaced IPC, CrPC and the Indian Evidence Act on 1 July 2024; use current national programme names, schedules and targets. When a guideline changed in the last 5 years, say what changed in "recent_change".

HOW TO RUN THIS TASK
This is a long task. Work through the jobs in order, one job at a time, and do not stop to ask me questions; make sensible choices and note them in the summary.
For each job:
  a. Plan. Read the job's concept list and decide what a student who knows the basics still gets wrong about each.
  b. Research. For each item open at least two independent sources where you can, and cross-check numbers, doses and cut-offs between them. If sources disagree, use the most authoritative and current one and mention the disagreement in "traps".
  c. Write the JSONL lines for the job.
  d. Check the job before moving on: the right number of lines; every field present; fact counts within the limits; every source_url is a page you opened in this task; no banned source; no item repeated anywhere in this batch; every quote really appears on its page.
When all jobs are done, check the whole batch once more for duplicates.

OUTPUT
1. Create one downloadable file named B097-ANT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B097-ANT-D-part2.jsonl (then part3 and so on).
```
