# B074-PED-R: Pediatrics, 1-research

Jobs: PED-R005, PED-R006, PED-R007, PED-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B074-PED-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B074-PED-R
SUBJECT: Pediatrics
JOBS (do all of them, in this order):
  - FILE PED-R005: TOPIC "Immunisation: Universal Immunisation Programme", COUNT 15
  - FILE PED-R006: TOPIC "Genetic syndromes", COUNT 15
  - FILE PED-R007: TOPIC "Paediatric infections", COUNT 15
  - FILE PED-R008: TOPIC "Paediatric respiratory disorders", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acute rheumatic fever (ARF)
Acute watery diarrhoea (AWD)
Apgar score
Apnoea of prematurity (AOP)
ARPKD (autosomal recessive PKD)
Asthma in children
Atrial septal defect (ASD)
Bartter syndrome
Benign rolandic epilepsy (BRE)
Birth injuries of the scalp
Breastfeeding contraindications
Breath-holding spells
Bronchiolitis (RSV)
Bronchopulmonary dysplasia (BPD)
Button battery ingestion
Cerebral palsy
Childhood absence epilepsy
Congenital diaphragmatic hernia
Congenital heart disease: CXR signs
Congenital hypothyroidism
Congenital syphilis
Congenital TORCH infections
Constitutional growth delay
Corrected age (preterm infant)
Cow's milk in infancy
Croup (laryngotracheobronchitis)
Dandy-Walker malformation
Developmental milestones
DiGeorge syndrome (22q11.2)
Diphtheria
Distal renal tubular acidosis (RTA)
Duodenal atresia
Ebstein anomaly
Edwards syndrome (trisomy 18)
Erythema infectiosum (fifth disease)
Failure to thrive (FTT)
Febrile seizures
Foreign body aspiration
Gastroschisis
Growth milestones (infant)
Haemolytic disease of newborn
Hand, foot and mouth disease
Heart failure in infants
Henoch-Schonlein purpura (HSP)
Hirschsprung disease
Hyperoxia test (cyanotic newborn)
Hypoplastic left heart syndrome (HLHS)
Hypoxic-ischaemic encephalopathy (HIE)
Innocent (Still) murmur
Intraventricular haemorrhage (IVH)
Kawasaki disease
Long QT syndrome
Maintenance IV fluids (Holliday-Segar)
Meconium aspiration syndrome (MAS)
MIS-C (multisystem inflammatory)
Mumps
Necrotising enterocolitis (NEC)
Neonatal abstinence syndrome (NAS)
Neonatal hypoglycaemia
Neonatal hypothermia (KMC)
Neonatal jaundice
Neonatal polycythaemia
Neonatal resuscitation (NRP)
Neonatal seizures
Neonatal sepsis and meningitis
Nephrotic syndrome in children
Neurofibromatosis type 1 (NF1)
New Ballard score (gestational age)
Nocturnal enuresis
Non-accidental trauma (child abuse)
Noonan syndrome
Nutritional rickets (vitamin D)
Oesophageal atresia with TEF
Paediatric headache (red flags)
Paediatric hypertension (AAP)
Patau syndrome (trisomy 13)
Patent ductus arteriosus (PDA)
Persistent diarrhoea
Persistent truncus arteriosus
Pertussis (whooping cough)
Pneumonia in children (IMNCI)
Post-streptococcal GN (PSGN)
Posterior urethral valves (PUV)
Precocious puberty
Primary teeth eruption
Primitive reflexes
Puberty onset (Tanner staging)
Pulmonary sequestration
Pyloric stenosis
Respiratory distress syndrome (RDS)
Reye syndrome
Roseola infantum (HHV-6)
Scarlet fever
Scurvy (vitamin C deficiency)
Severe acute malnutrition (SAM)
Silverman-Anderson score
Spinal muscular atrophy (SMA)
Staphylococcal pneumonia
Subacute sclerosing panencephalitis
Supraventricular tachycardia (SVT)
Tetralogy of Fallot
Total anomalous pulmonary return (TAPVR)
Transient tachypnoea of newborn (TTN)
Transposition of great arteries (TGA)
Tricuspid atresia
Turner syndrome (45,X)
Umbilical granuloma
Umbilical hernia
Varicella (chickenpox)
Ventricular septal defect (VSD)
Vesicoureteric reflux (VUR)
Vitamin A deficiency (xerophthalmia)
Vitamin K deficiency bleeding
West syndrome (infantile spasms)
Williams syndrome
Wilms tumour (nephroblastoma)
X-linked hypophosphatemic rickets (XLH)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Pediatrics",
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
1. Create one downloadable file named B074-PED-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B074-PED-R-part2.jsonl (then part3 and so on).
```
