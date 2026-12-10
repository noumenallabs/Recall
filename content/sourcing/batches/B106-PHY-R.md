# B106-PHY-R: Physiology, 1-research

Jobs: PHY-R005, PHY-R006, PHY-R007, PHY-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B106-PHY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B106-PHY-R
SUBJECT: Physiology
JOBS (do all of them, in this order):
  - FILE PHY-R005: TOPIC "Respiratory physiology", COUNT 15
  - FILE PHY-R006: TOPIC "Renal physiology", COUNT 15
  - FILE PHY-R007: TOPIC "Gastrointestinal physiology", COUNT 15
  - FILE PHY-R008: TOPIC "Endocrine physiology", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Accommodation reflex
Acid-base disorders
Adrenal medulla catecholamines
Aerospace physiology
Ageing physiology
Alveolar gas equation
Alveolar ventilation and dead space
Appetite hormones (ghrelin, leptin)
Arterial compliance and pulse
Auditory pathway and middle ear
Autonomic nervous system
Basal ganglia pathways
Bile salts and fat digestion
Blood pressure, flow and resistance
Blood-brain barrier and CSF
Body fluid compartments
Calcium and phosphate homeostasis
Carbon dioxide transport
Cardiac action potential
Cardiac conduction and pacemaker
Cardiac cycle and JVP
Cardiac output and venous return
Cardiovascular reflexes
Cell junctions
Chemical synapse transmission
Circadian rhythm and melatonin
Cochlea: transduction and tonotopy
Control of breathing
Cortical areas and syndromes
Cortisol and adrenal androgens
Countercurrent multiplier
Diving and hyperbaric physiology
Double Bohr effect (placenta)
Electromyography and muscle disease
Energy expenditure and metabolism
Enteric nervous system reflexes
Erection and ejaculation
Exercise physiology
Feedback and feedforward control
Fetal circulation shunts
Frank-Starling law and contractility
Gas diffusion and DLCO
Gastric acid secretion
Gastric motility and emptying
Glomerular filtration (GFR)
Glucagon and counter-regulation
Glycoprotein hormones and inhibin
Growth hormone
Haematopoiesis and blood cells
Heart sounds: S2 and S4
High altitude physiology
Hippocampus, LTP and memory
Hypocalcaemia and tetany
Hypothalamic nuclei and pituitary
Hypoxia and cyanosis
Insulin secretion
Intestinal absorption
Intracellular signalling pathways
Laplace law (wall stress)
Liver acinus and hepatic flow
Local blood flow control
Lung volumes and compliance
Male reproductive hormones
Membrane fluidity and trafficking
Membrane transport
Menstrual cycle
Micturition and urinary outflow
Motor units and fibre types
Muscle spindle and Golgi tendon organ
Nerve action potential
Nerve conduction and fibre types
Neuromuscular junction
Oogenesis and fertilisation
Ovarian steroid synthesis
Oxygen content and Hb derivatives
Oxygen–haemoglobin dissociation curve
Pain modulation
Pancreatic and duodenal secretion
Potassium homeostasis
Proximal tubule transport
Pulmonary circulation
Pulmonary surfactant
Regional circulation
Renal acid-base handling
Renal autoregulation and TGF
Renal clearance
Renin–angiotensin–aldosterone system
Resting membrane potential
Retinal phototransduction
Shock and cardiac tamponade
Skeletal muscle contraction
Sleep physiology
Small bowel motility (MMC)
Smooth muscle contraction
Somatosensory pathways
Spermatogenesis and sperm function
Spinal reflexes
Spirometry and airway mechanics
Starling forces
Swallowing, saliva and achalasia
Taste and smell
Thermoregulation
Thick ascending limb (NKCC2)
Thyroid hormones
Tonicity and osmolality
V/Q mismatch and shunt
Vasopressin (ADH)
Vestibular system

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Physiology",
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
1. Create one downloadable file named B106-PHY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B106-PHY-R-part2.jsonl (then part3 and so on).
```
