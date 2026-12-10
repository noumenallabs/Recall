# B089-ANT-R: Anatomy, 1-research

Jobs: ANT-R001, ANT-R002, ANT-R003, ANT-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B089-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B089-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R001: TOPIC "General anatomy", part 1 of 3, COUNT 15
  - FILE ANT-R002: TOPIC "General anatomy", part 2 of 3, COUNT 15
  - FILE ANT-R003: TOPIC "General anatomy", part 3 of 3, COUNT 15
  - FILE ANT-R004: TOPIC "General embryology", part 1 of 3, COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Adductor canal and obturator nerve
Adrenal gland embryology
Area postrema
Axillary artery injury
Axillary lymph node levels
Benedikt syndrome
Brachial plexus branches
Brain vesicles
Bronchopulmonary segments
Brown-Sequard syndrome
Calot's triangle
Cardiac muscle histology
Carotid sheath
Cartilage types
Cavernous sinus
Cerebellum
Colonic watershed
Coronary artery dominance
Couinaud segments
Cranial parasympathetic ganglia
CSF pathways
Cubital fossa
Danger spaces and triangles of head
Diaphragm: openings and thoracic duct
Dorsalis pedis artery
Erb's palsy (upper trunk)
External laryngeal nerve
Femoral triangle
Fetal circulation remnants
Glossopharyngeal nerve
Great saphenous vein
Hand intrinsic muscles
Heart: chambers and sinuses
Hip joint ligaments
Horseshoe kidney
Hypoglossal nerve palsy
Infrahyoid muscles
Inguinal canal and hernia
Internal iliac artery
Kiesselbach plexus
Klumpke palsy (lower trunk)
Knee joint
Lateral medullary syndrome
Layers of the sole
Lesser sac (omental bursa)
Long thoracic nerve injury
Lower limb lymphatic drainage
Medial medullary syndrome
Median nerve injury
Mediastinum
Meninges and skull base
Meralgia paresthetica
Microglia origin
Midgut: rotation and derivatives
Millard-Gubler syndrome
Muscles of mastication
Neural tube and neural crest
Notochord remnant
Oculomotor nerve palsy
Palm: arches and fascial spaces
Papez circuit
Pelvic floor and perineum
Peripheral nerve layers
Pharyngeal arches and pouches
Pleura and intercostal space
Popliteal fossa
Portal vein
Posterior cricoarytenoid (PCA)
Prostate zones (McNeal)
Radial nerve injury
Rectus sheath
Recurrent laryngeal nerve
Respiratory bronchiole histology
Retroperitoneal organs
Rotator cuff
Salivary glands
Sciatic nerve and branches
Small intestine histology
Spinal accessory nerve injury
Spinal cord: termination and supply
Subtalar joint
Syringomyelia
Thalamus and optic radiation
Thoracic outlet syndrome
Thumb: snuffbox and CMC joint
Thymus
Thyroid isthmus
Transitional epithelium
Trendelenburg sign
Trochlear nerve (CN IV)
Tympanic membrane and middle ear
Ulnar nerve injury
Ureter in pelvic surgery
Urogenital embryology

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
 "topic": "<the job's TOPIC, copied exactly>",
 "subtopic": "a narrower heading inside the topic",
 "concept": "short, standard name of the concept",
 "why_tested": "one sentence: why the exam asks about it",
 "yield": "high | medium | low",
 "facts": [{"claim": "one testable fact, in your own words", "quote": "up to 25 words copied exactly from the page that support the claim", "source_url": "https://...", "source_title": "...", "source_type": "guideline | government | journal | textbook | society | encyclopedia"}],
 "clinical_angle": "a typical patient presentation or exam scenario where this concept decides the answer (a description, not a question)",
 "numbers": ["exam-relevant values, doses, cut-offs, stages or classifications, each with its unit"],
 "confused_with": [{"concept": "what students mix it up with", "difference": "the one feature that tells them apart"}],
 "traps": ["a common mistake, and what is actually true"],
 "recent_change": "what changed in the guideline or law and when, with the source title, or an empty string",
 "image_idea": "an image type that could test this (X-ray, specimen, fundus photo, instrument, ECG, etc.), or an empty string"}

LIMITS
- 5 to 8 facts per concept, each one clear, checkable statement. At least two different websites across a concept's facts.
- 1 to 3 confused_with entries and 1 to 3 traps per concept.
- numbers may be an empty list when the concept has none.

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
  a. Plan. List more candidate concepts than COUNT, drop any already in our bank or used earlier in this batch, and keep the COUNT most exam-relevant.
  b. Research. For each item open at least two independent sources where you can, and cross-check numbers, doses and cut-offs between them. If sources disagree, use the most authoritative and current one and mention the disagreement in "traps".
  c. Write the JSONL lines for the job.
  d. Check the job before moving on: the right number of lines; every field present; fact counts within the limits; every source_url is a page you opened in this task; no banned source; no item repeated anywhere in this batch; every quote really appears on its page.
When all jobs are done, check the whole batch once more for duplicates.

OUTPUT
1. Create one downloadable file named B089-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B089-ANT-R-part2.jsonl (then part3 and so on).
```
