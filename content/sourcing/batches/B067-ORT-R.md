# B067-ORT-R: Orthopaedics, 1-research

Jobs: ORT-R005, ORT-R006, ORT-R007, ORT-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B067-ORT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B067-ORT-R
SUBJECT: Orthopaedics
JOBS (do all of them, in this order):
  - FILE ORT-R005: TOPIC "Dislocations", COUNT 15
  - FILE ORT-R006: TOPIC "Peripheral nerve injuries", COUNT 15
  - FILE ORT-R007: TOPIC "Bone and joint infections, including spinal TB", COUNT 15
  - FILE ORT-R008: TOPIC "Bone tumours", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Achilles tendon rupture
Achondroplasia
Acute compartment syndrome (ACS)
Acute hematogenous osteomyelitis
Adhesive capsulitis (frozen shoulder)
Adolescent idiopathic scoliosis (AIS)
Adult flatfoot (PTT dysfunction)
Ankle fracture (Weber, Maisonneuve)
Anterior cruciate ligament (ACL)
Anterior shoulder dislocation
Atypical femoral fracture
Avascular necrosis of femoral head
Baker cyst (popliteal cyst)
Bennett fracture
Biceps tendon rupture
Blount disease (tibia vara)
Bone cysts (simple and aneurysmal)
Bone tumour epicentres
Brachial plexus: Erb's palsy
Bucket-handle meniscal tear
C1-C2 injuries and instability
Calcaneus fracture
Carpal tunnel syndrome
Cauda equina syndrome
Cervical spondylotic myelopathy
Charcot neuroarthropathy
Chondroblastoma
Chondrosarcoma
Chordoma
Chronic osteomyelitis (Brodie abscess)
Clavicle fracture
Clubfoot (CTEV)
Colles fracture
Common peroneal nerve palsy
Complex regional pain syndrome (CRPS)
Congenital muscular torticollis
De Quervain tenosynovitis
Developmental dysplasia of hip (DDH)
Dupuytren contracture
Ewing sarcoma
Fat embolism syndrome
Femoral neck fracture
Femoral shaft fracture
Fifth metatarsal base fracture (Jones)
Finger tendon avulsions (mallet, jersey)
Fracture healing (primary vs secondary)
Giant cell tumour (GCT)
Hallux valgus
Hook of hamate fracture
Housemaid's knee (prepatellar)
Impending pathologic fracture
Intertrochanteric fracture
Klippel-Feil syndrome
Knee dislocation
Lateral ankle sprain
Lateral epicondylitis
Lateral humeral condyle fracture
Legg-Calve-Perthes disease
Lisfranc injury
Lumbar disc herniation (L5-S1)
Lumbar spinal stenosis
Lunate dislocation
Madelung deformity
Melorheostosis
Monteggia fracture-dislocation
Morton neuroma
Myositis ossificans
Non-ossifying fibroma
Nonunion and bone grafting
Nursemaid elbow (pulled elbow)
Olecranon bursitis
Ollier and Maffucci syndromes
Open fracture management
Osgood-Schlatter disease
Osteochondritis dissecans
Osteochondroma
Osteoid osteoma
Osteopetrosis
Osteosarcoma
Patella fracture
Patellar dislocation (lateral)
Pelvic ring fracture (Young-Burgess)
Peripheral nerve injury (Seddon)
Pigmented villonodular synovitis (PVNS)
Piriformis syndrome
Plantar fasciitis
Posterior cruciate ligament (PCL)
Posterior hip dislocation
Posterior shoulder dislocation
Prosthetic joint infection
Pyogenic flexor tenosynovitis
Radial head fracture
Radial nerve palsy
Rotator cuff tear
Salter-Harris fractures
Scaphoid fracture
Septic arthritis
Skeletal tuberculosis (Pott spine)
Skier's thumb (UCL injury)
Slipped capital femoral epiphysis (SCFE)
Soft tissue sarcoma (synovial sarcoma)
Spinal cord injury syndromes
Spondylolysis and spondylolisthesis
Supracondylar humerus fracture
Talus neck fracture
Tarsal tunnel syndrome
Thoracolumbar fracture (Denis)
Tibial plateau fracture
Toddler's fracture
Total hip arthroplasty dislocation
Trendelenburg gait
Trigger finger
Ulnar nerve palsy
Unhappy triad (O'Donoghue)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Orthopaedics",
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
1. Create one downloadable file named B067-ORT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B067-ORT-R-part2.jsonl (then part3 and so on).
```
