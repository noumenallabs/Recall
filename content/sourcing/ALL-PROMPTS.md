# All ChatGPT prompts: 110 long-run batches

How to use: run them in order, one per new ChatGPT chat, in **Agent mode** (or a normal chat with web search on).
Copy everything inside one box, paste, send, and save the file it returns under the batch name (for example `B001-RAD-R.jsonl`). Send the files to Claude.

| #   | Batch                     | Subject           | Type         | Jobs                                   | Questions, about |
| --- | ------------------------- | ----------------- | ------------ | -------------------------------------- | ---------------- |
| 1   | [B001-RAD-R](#b001-rad-r) | Radiology         | New concepts | RAD-R002, RAD-R003, RAD-R004, RAD-R005 | 168              |
| 2   | [B002-RAD-R](#b002-rad-r) | Radiology         | New concepts | RAD-R006, RAD-R007, RAD-R008, RAD-R009 | 168              |
| 3   | [B003-RAD-R](#b003-rad-r) | Radiology         | New concepts | RAD-R010                               | 42               |
| 4   | [B004-RAD-D](#b004-rad-d) | Radiology         | Go deeper    | RAD-D011, RAD-D012                     | 31               |
| 5   | [B005-RAD-I](#b005-rad-i) | Radiology         | Images       | RAD-I013, RAD-I014, RAD-I015, RAD-I016 | 28               |
| 6   | [B006-RAD-I](#b006-rad-i) | Radiology         | Images       | RAD-I017, RAD-I018, RAD-I019, RAD-I020 | 28               |
| 7   | [B007-RAD-I](#b007-rad-i) | Radiology         | Images       | RAD-I021, RAD-I022, RAD-I023, RAD-I024 | 28               |
| 8   | [B008-RAD-I](#b008-rad-i) | Radiology         | Images       | RAD-I025, RAD-I026, RAD-I027, RAD-I028 | 28               |
| 9   | [B009-RAD-I](#b009-rad-i) | Radiology         | Images       | RAD-I029, RAD-I030, RAD-I031, RAD-I032 | 28               |
| 10  | [B010-RAD-I](#b010-rad-i) | Radiology         | Images       | RAD-I033, RAD-I034, RAD-I035, RAD-I036 | 28               |
| 11  | [B011-RAD-I](#b011-rad-i) | Radiology         | Images       | RAD-I037, RAD-I038, RAD-I039, RAD-I040 | 28               |
| 12  | [B012-RAD-I](#b012-rad-i) | Radiology         | Images       | RAD-I041, RAD-I042, RAD-I043, RAD-I044 | 28               |
| 13  | [B013-RAD-I](#b013-rad-i) | Radiology         | Images       | RAD-I045, RAD-I046, RAD-I047, RAD-I048 | 28               |
| 14  | [B014-PSY-R](#b014-psy-r) | Psychiatry        | New concepts | PSY-R001, PSY-R002, PSY-R003, PSY-R004 | 168              |
| 15  | [B015-PSY-R](#b015-psy-r) | Psychiatry        | New concepts | PSY-R005, PSY-R006, PSY-R007, PSY-R008 | 168              |
| 16  | [B016-PSY-R](#b016-psy-r) | Psychiatry        | New concepts | PSY-R009, PSY-R010, PSY-R011, PSY-R012 | 168              |
| 17  | [B017-PSY-R](#b017-psy-r) | Psychiatry        | New concepts | PSY-R013                               | 42               |
| 18  | [B018-PSY-D](#b018-psy-d) | Psychiatry        | Go deeper    | PSY-D014, PSY-D015, PSY-D016, PSY-D017 | 95               |
| 19  | [B019-ANA-R](#b019-ana-r) | Anaesthesia       | New concepts | ANA-R001, ANA-R002, ANA-R003, ANA-R004 | 168              |
| 20  | [B020-ANA-R](#b020-ana-r) | Anaesthesia       | New concepts | ANA-R005, ANA-R006, ANA-R007, ANA-R008 | 168              |
| 21  | [B021-ANA-R](#b021-ana-r) | Anaesthesia       | New concepts | ANA-R009, ANA-R010, ANA-R011, ANA-R012 | 168              |
| 22  | [B022-ANA-R](#b022-ana-r) | Anaesthesia       | New concepts | ANA-R013, ANA-R014                     | 84               |
| 23  | [B023-ANA-D](#b023-ana-d) | Anaesthesia       | Go deeper    | ANA-D015, ANA-D016, ANA-D017           | 59               |
| 24  | [B024-DER-R](#b024-der-r) | Dermatology       | New concepts | DER-R001, DER-R002, DER-R003, DER-R004 | 168              |
| 25  | [B025-DER-R](#b025-der-r) | Dermatology       | New concepts | DER-R005, DER-R006, DER-R007           | 126              |
| 26  | [B026-DER-D](#b026-der-d) | Dermatology       | Go deeper    | DER-D008, DER-D009, DER-D010, DER-D011 | 112              |
| 27  | [B027-DER-D](#b027-der-d) | Dermatology       | Go deeper    | DER-D012                               | 20               |
| 28  | [B028-DER-I](#b028-der-i) | Dermatology       | Images       | DER-I013, DER-I014, DER-I015, DER-I016 | 28               |
| 29  | [B029-DER-I](#b029-der-i) | Dermatology       | Images       | DER-I017, DER-I018, DER-I019, DER-I020 | 28               |
| 30  | [B030-DER-I](#b030-der-i) | Dermatology       | Images       | DER-I021, DER-I022, DER-I023, DER-I024 | 28               |
| 31  | [B031-DER-I](#b031-der-i) | Dermatology       | Images       | DER-I025, DER-I026, DER-I027, DER-I028 | 28               |
| 32  | [B032-DER-I](#b032-der-i) | Dermatology       | Images       | DER-I029, DER-I030, DER-I031, DER-I032 | 28               |
| 33  | [B033-DER-I](#b033-der-i) | Dermatology       | Images       | DER-I033, DER-I034, DER-I035, DER-I036 | 28               |
| 34  | [B034-DER-I](#b034-der-i) | Dermatology       | Images       | DER-I037, DER-I038, DER-I039, DER-I040 | 28               |
| 35  | [B035-DER-I](#b035-der-i) | Dermatology       | Images       | DER-I041                               | 7                |
| 36  | [B036-ENT-R](#b036-ent-r) | ENT               | New concepts | ENT-R001, ENT-R002, ENT-R003, ENT-R004 | 168              |
| 37  | [B037-ENT-R](#b037-ent-r) | ENT               | New concepts | ENT-R005, ENT-R006, ENT-R007, ENT-R008 | 168              |
| 38  | [B038-ENT-R](#b038-ent-r) | ENT               | New concepts | ENT-R009, ENT-R010, ENT-R011, ENT-R012 | 168              |
| 39  | [B039-ENT-R](#b039-ent-r) | ENT               | New concepts | ENT-R013, ENT-R014, ENT-R015, ENT-R016 | 168              |
| 40  | [B040-ENT-D](#b040-ent-d) | ENT               | Go deeper    | ENT-D017, ENT-D018, ENT-D019, ENT-D020 | 112              |
| 41  | [B041-ENT-D](#b041-ent-d) | ENT               | Go deeper    | ENT-D021                               | 11               |
| 42  | [B042-ENT-I](#b042-ent-i) | ENT               | Images       | ENT-I022, ENT-I023, ENT-I024, ENT-I025 | 28               |
| 43  | [B043-ENT-I](#b043-ent-i) | ENT               | Images       | ENT-I026, ENT-I027, ENT-I028, ENT-I029 | 28               |
| 44  | [B044-ENT-I](#b044-ent-i) | ENT               | Images       | ENT-I030                               | 7                |
| 45  | [B045-OPH-R](#b045-oph-r) | Ophthalmology     | New concepts | OPH-R001, OPH-R002, OPH-R003, OPH-R004 | 168              |
| 46  | [B046-OPH-R](#b046-oph-r) | Ophthalmology     | New concepts | OPH-R005, OPH-R006, OPH-R007, OPH-R008 | 168              |
| 47  | [B047-OPH-R](#b047-oph-r) | Ophthalmology     | New concepts | OPH-R009, OPH-R010, OPH-R011, OPH-R012 | 168              |
| 48  | [B048-OPH-R](#b048-oph-r) | Ophthalmology     | New concepts | OPH-R013, OPH-R014                     | 84               |
| 49  | [B049-OPH-D](#b049-oph-d) | Ophthalmology     | Go deeper    | OPH-D015, OPH-D016, OPH-D017, OPH-D018 | 112              |
| 50  | [B050-OPH-D](#b050-oph-d) | Ophthalmology     | Go deeper    | OPH-D019                               | 11               |
| 51  | [B051-OPH-I](#b051-oph-i) | Ophthalmology     | Images       | OPH-I020, OPH-I021, OPH-I022, OPH-I023 | 28               |
| 52  | [B052-OPH-I](#b052-oph-i) | Ophthalmology     | Images       | OPH-I024, OPH-I025, OPH-I026, OPH-I027 | 28               |
| 53  | [B053-OPH-I](#b053-oph-i) | Ophthalmology     | Images       | OPH-I028, OPH-I029, OPH-I030, OPH-I031 | 28               |
| 54  | [B054-OPH-I](#b054-oph-i) | Ophthalmology     | Images       | OPH-I032, OPH-I033, OPH-I034, OPH-I035 | 28               |
| 55  | [B055-OPH-I](#b055-oph-i) | Ophthalmology     | Images       | OPH-I036, OPH-I037, OPH-I038, OPH-I039 | 28               |
| 56  | [B056-OPH-I](#b056-oph-i) | Ophthalmology     | Images       | OPH-I040                               | 7                |
| 57  | [B057-FMT-R](#b057-fmt-r) | Forensic Medicine | New concepts | FMT-R001, FMT-R002, FMT-R003, FMT-R004 | 168              |
| 58  | [B058-FMT-R](#b058-fmt-r) | Forensic Medicine | New concepts | FMT-R005, FMT-R006, FMT-R007, FMT-R008 | 168              |
| 59  | [B059-FMT-R](#b059-fmt-r) | Forensic Medicine | New concepts | FMT-R009, FMT-R010, FMT-R011, FMT-R012 | 168              |
| 60  | [B060-FMT-R](#b060-fmt-r) | Forensic Medicine | New concepts | FMT-R013                               | 42               |
| 61  | [B061-FMT-D](#b061-fmt-d) | Forensic Medicine | Go deeper    | FMT-D014, FMT-D015, FMT-D016, FMT-D017 | 112              |
| 62  | [B062-FMT-D](#b062-fmt-d) | Forensic Medicine | Go deeper    | FMT-D018, FMT-D019, FMT-D020, FMT-D021 | 87               |
| 63  | [B063-FMT-I](#b063-fmt-i) | Forensic Medicine | Images       | FMT-I022, FMT-I023, FMT-I024, FMT-I025 | 28               |
| 64  | [B064-FMT-I](#b064-fmt-i) | Forensic Medicine | Images       | FMT-I026, FMT-I027, FMT-I028, FMT-I029 | 28               |
| 65  | [B065-FMT-I](#b065-fmt-i) | Forensic Medicine | Images       | FMT-I030, FMT-I031, FMT-I032           | 21               |
| 66  | [B066-ORT-R](#b066-ort-r) | Orthopaedics      | New concepts | ORT-R001, ORT-R002, ORT-R003, ORT-R004 | 168              |
| 67  | [B067-ORT-R](#b067-ort-r) | Orthopaedics      | New concepts | ORT-R005, ORT-R006, ORT-R007, ORT-R008 | 168              |
| 68  | [B068-ORT-D](#b068-ort-d) | Orthopaedics      | Go deeper    | ORT-D009, ORT-D010, ORT-D011, ORT-D012 | 112              |
| 69  | [B069-ORT-D](#b069-ort-d) | Orthopaedics      | Go deeper    | ORT-D013, ORT-D014, ORT-D015, ORT-D016 | 106              |
| 70  | [B070-ORT-I](#b070-ort-i) | Orthopaedics      | Images       | ORT-I017, ORT-I018, ORT-I019, ORT-I020 | 28               |
| 71  | [B071-ORT-I](#b071-ort-i) | Orthopaedics      | Images       | ORT-I021, ORT-I022, ORT-I023, ORT-I024 | 28               |
| 72  | [B072-ORT-I](#b072-ort-i) | Orthopaedics      | Images       | ORT-I025, ORT-I026, ORT-I027           | 21               |
| 73  | [B073-PED-R](#b073-ped-r) | Pediatrics        | New concepts | PED-R001, PED-R002, PED-R003, PED-R004 | 168              |
| 74  | [B074-PED-R](#b074-ped-r) | Pediatrics        | New concepts | PED-R005, PED-R006, PED-R007, PED-R008 | 168              |
| 75  | [B075-PED-R](#b075-ped-r) | Pediatrics        | New concepts | PED-R009, PED-R010, PED-R011, PED-R012 | 168              |
| 76  | [B076-PED-R](#b076-ped-r) | Pediatrics        | New concepts | PED-R013, PED-R014, PED-R015, PED-R016 | 168              |
| 77  | [B077-PED-D](#b077-ped-d) | Pediatrics        | Go deeper    | PED-D017, PED-D018, PED-D019, PED-D020 | 112              |
| 78  | [B078-PED-D](#b078-ped-d) | Pediatrics        | Go deeper    | PED-D021, PED-D022, PED-D023, PED-D024 | 112              |
| 79  | [B079-PED-D](#b079-ped-d) | Pediatrics        | Go deeper    | PED-D025, PED-D026, PED-D027, PED-D028 | 104              |
| 80  | [B080-PED-I](#b080-ped-i) | Pediatrics        | Images       | PED-I029, PED-I030, PED-I031, PED-I032 | 28               |
| 81  | [B081-BIO-R](#b081-bio-r) | Biochemistry      | New concepts | BIO-R001, BIO-R002, BIO-R003, BIO-R004 | 168              |
| 82  | [B082-BIO-R](#b082-bio-r) | Biochemistry      | New concepts | BIO-R005, BIO-R006, BIO-R007, BIO-R008 | 168              |
| 83  | [B083-BIO-R](#b083-bio-r) | Biochemistry      | New concepts | BIO-R009, BIO-R010, BIO-R011, BIO-R012 | 168              |
| 84  | [B084-BIO-R](#b084-bio-r) | Biochemistry      | New concepts | BIO-R013, BIO-R014, BIO-R015, BIO-R016 | 168              |
| 85  | [B085-BIO-D](#b085-bio-d) | Biochemistry      | Go deeper    | BIO-D017, BIO-D018, BIO-D019, BIO-D020 | 112              |
| 86  | [B086-BIO-D](#b086-bio-d) | Biochemistry      | Go deeper    | BIO-D021, BIO-D022, BIO-D023, BIO-D024 | 112              |
| 87  | [B087-BIO-D](#b087-bio-d) | Biochemistry      | Go deeper    | BIO-D025, BIO-D026, BIO-D027, BIO-D028 | 112              |
| 88  | [B088-BIO-D](#b088-bio-d) | Biochemistry      | Go deeper    | BIO-D029, BIO-D030                     | 45               |
| 89  | [B089-ANT-R](#b089-ant-r) | Anatomy           | New concepts | ANT-R001, ANT-R002, ANT-R003, ANT-R004 | 168              |
| 90  | [B090-ANT-R](#b090-ant-r) | Anatomy           | New concepts | ANT-R005, ANT-R006, ANT-R007, ANT-R008 | 168              |
| 91  | [B091-ANT-R](#b091-ant-r) | Anatomy           | New concepts | ANT-R009, ANT-R010, ANT-R011, ANT-R012 | 168              |
| 92  | [B092-ANT-R](#b092-ant-r) | Anatomy           | New concepts | ANT-R013, ANT-R014, ANT-R015, ANT-R016 | 168              |
| 93  | [B093-ANT-R](#b093-ant-r) | Anatomy           | New concepts | ANT-R017, ANT-R018, ANT-R019, ANT-R020 | 168              |
| 94  | [B094-ANT-R](#b094-ant-r) | Anatomy           | New concepts | ANT-R021, ANT-R022, ANT-R023, ANT-R024 | 168              |
| 95  | [B095-ANT-R](#b095-ant-r) | Anatomy           | New concepts | ANT-R025, ANT-R026, ANT-R027           | 126              |
| 96  | [B096-ANT-D](#b096-ant-d) | Anatomy           | Go deeper    | ANT-D028, ANT-D029, ANT-D030, ANT-D031 | 112              |
| 97  | [B097-ANT-D](#b097-ant-d) | Anatomy           | Go deeper    | ANT-D032, ANT-D033, ANT-D034, ANT-D035 | 112              |
| 98  | [B098-ANT-D](#b098-ant-d) | Anatomy           | Go deeper    | ANT-D036, ANT-D037                     | 39               |
| 99  | [B099-ANT-I](#b099-ant-i) | Anatomy           | Images       | ANT-I038, ANT-I039, ANT-I040, ANT-I041 | 28               |
| 100 | [B100-ANT-I](#b100-ant-i) | Anatomy           | Images       | ANT-I042, ANT-I043, ANT-I044, ANT-I045 | 28               |
| 101 | [B101-ANT-I](#b101-ant-i) | Anatomy           | Images       | ANT-I046, ANT-I047, ANT-I048, ANT-I049 | 28               |
| 102 | [B102-ANT-I](#b102-ant-i) | Anatomy           | Images       | ANT-I050, ANT-I051, ANT-I052, ANT-I053 | 28               |
| 103 | [B103-ANT-I](#b103-ant-i) | Anatomy           | Images       | ANT-I054, ANT-I055, ANT-I056, ANT-I057 | 28               |
| 104 | [B104-ANT-I](#b104-ant-i) | Anatomy           | Images       | ANT-I058                               | 7                |
| 105 | [B105-PHY-R](#b105-phy-r) | Physiology        | New concepts | PHY-R001, PHY-R002, PHY-R003, PHY-R004 | 168              |
| 106 | [B106-PHY-R](#b106-phy-r) | Physiology        | New concepts | PHY-R005, PHY-R006, PHY-R007, PHY-R008 | 168              |
| 107 | [B107-PHY-R](#b107-phy-r) | Physiology        | New concepts | PHY-R009                               | 42               |
| 108 | [B108-PHY-D](#b108-phy-d) | Physiology        | Go deeper    | PHY-D010, PHY-D011, PHY-D012, PHY-D013 | 112              |
| 109 | [B109-PHY-D](#b109-phy-d) | Physiology        | Go deeper    | PHY-D014, PHY-D015, PHY-D016, PHY-D017 | 112              |
| 110 | [B110-PHY-D](#b110-phy-d) | Physiology        | Go deeper    | PHY-D018                               | 28               |

## B001-RAD-R

Radiology, new concepts.
Jobs: RAD-R002, RAD-R003, RAD-R004, RAD-R005. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B001-RAD-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B001-RAD-R
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-R002: TOPIC "Imaging modalities: X-ray, CT, MRI, ultrasound", COUNT 15
  - FILE RAD-R003: TOPIC "Contrast agents and reactions", COUNT 15
  - FILE RAD-R004: TOPIC "Chest X-ray signs", COUNT 15
  - FILE RAD-R005: TOPIC "Lung and pleura imaging", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Bergonié-Tribondeau law
Classic radiological signs
Deterministic vs stochastic effects
Epidural haematoma
Gadolinium-based contrast agents
Hounsfield units (HU)
MRI T1 and T2 signal
Occupational radiation dose limits
Pneumoperitoneum
Subdural haematoma
Ultrasound probe frequency
X-ray production in the diagnostic tube
Photoelectric absorption and Compton scattering
Radiographic exposure factors: kVp and mAs
Beam filtration and half-value layer
Radiation quantities and units
Time, distance and shielding
Collimation and anti-scatter grids
Helical CT pitch
CTDIvol, DLP and size-specific dose estimate
Justification, optimization and diagnostic reference levels
Fluoroscopy dose optimization and follow-up
Staff positioning and shielding in interventional radiology
Personal dosimeters and TLD badges
Imaging in pregnancy and fetal radiation dose
Radiation protection in paediatric CT

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B001-RAD-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B001-RAD-R-part2.jsonl (then part3 and so on).
```

## B002-RAD-R

Radiology, new concepts.
Jobs: RAD-R006, RAD-R007, RAD-R008, RAD-R009. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B002-RAD-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B002-RAD-R
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-R006: TOPIC "Cardiac and vascular imaging", COUNT 15
  - FILE RAD-R007: TOPIC "GI tract imaging and barium signs", COUNT 15
  - FILE RAD-R008: TOPIC "Hepatobiliary and pancreatic imaging", COUNT 15
  - FILE RAD-R009: TOPIC "Genitourinary imaging", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Bergonié-Tribondeau law
Classic radiological signs
Deterministic vs stochastic effects
Epidural haematoma
Gadolinium-based contrast agents
Hounsfield units (HU)
MRI T1 and T2 signal
Occupational radiation dose limits
Pneumoperitoneum
Subdural haematoma
Ultrasound probe frequency
X-ray production in the diagnostic tube
Photoelectric absorption and Compton scattering
Radiographic exposure factors: kVp and mAs
Beam filtration and half-value layer
Radiation quantities and units
Time, distance and shielding
Collimation and anti-scatter grids
Helical CT pitch
CTDIvol, DLP and size-specific dose estimate
Justification, optimization and diagnostic reference levels
Fluoroscopy dose optimization and follow-up
Staff positioning and shielding in interventional radiology
Personal dosimeters and TLD badges
Imaging in pregnancy and fetal radiation dose
Radiation protection in paediatric CT

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B002-RAD-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B002-RAD-R-part2.jsonl (then part3 and so on).
```

## B003-RAD-R

Radiology, new concepts.
Jobs: RAD-R010. About 42 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B003-RAD-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B003-RAD-R
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-R010: TOPIC "Neuroradiology: brain CT and MRI", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Bergonié-Tribondeau law
Classic radiological signs
Deterministic vs stochastic effects
Epidural haematoma
Gadolinium-based contrast agents
Hounsfield units (HU)
MRI T1 and T2 signal
Occupational radiation dose limits
Pneumoperitoneum
Subdural haematoma
Ultrasound probe frequency
X-ray production in the diagnostic tube
Photoelectric absorption and Compton scattering
Radiographic exposure factors: kVp and mAs
Beam filtration and half-value layer
Radiation quantities and units
Time, distance and shielding
Collimation and anti-scatter grids
Helical CT pitch
CTDIvol, DLP and size-specific dose estimate
Justification, optimization and diagnostic reference levels
Fluoroscopy dose optimization and follow-up
Staff positioning and shielding in interventional radiology
Personal dosimeters and TLD badges
Imaging in pregnancy and fetal radiation dose
Radiation protection in paediatric CT

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B003-RAD-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B003-RAD-R-part2.jsonl (then part3 and so on).
```

## B004-RAD-D

Radiology, go deeper.
Jobs: RAD-D011, RAD-D012. About 31 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B004-RAD-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B004-RAD-D
SUBJECT: Radiology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE RAD-D011: 10 concepts
     - Subdural haematoma
     - Bergonié-Tribondeau law
     - Classic radiological signs
     - Deterministic vs stochastic effects
     - Epidural haematoma
     - Hounsfield units (HU)
     - MRI T1 and T2 signal
     - Occupational radiation dose limits
     - Pneumoperitoneum
     - Ultrasound probe frequency
  - FILE RAD-D012: 1 concepts
     - Gadolinium-based contrast agents

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B004-RAD-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B004-RAD-D-part2.jsonl (then part3 and so on).
```

## B005-RAD-I

Radiology, images.
Jobs: RAD-I013, RAD-I014, RAD-I015, RAD-I016. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B005-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B005-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I013: TOPIC "Radiation physics and protection", COUNT 10
  - FILE RAD-I014: TOPIC "Imaging modalities: X-ray, CT, MRI, ultrasound", COUNT 10
  - FILE RAD-I015: TOPIC "Contrast agents and reactions", COUNT 10
  - FILE RAD-I016: TOPIC "Chest X-ray signs", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B005-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B005-RAD-I-part2.jsonl (then part3 and so on).
```

## B006-RAD-I

Radiology, images.
Jobs: RAD-I017, RAD-I018, RAD-I019, RAD-I020. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B006-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B006-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I017: TOPIC "Lung and pleura imaging", COUNT 10
  - FILE RAD-I018: TOPIC "Cardiac and vascular imaging", COUNT 10
  - FILE RAD-I019: TOPIC "GI tract imaging and barium signs", COUNT 10
  - FILE RAD-I020: TOPIC "Hepatobiliary and pancreatic imaging", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B006-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B006-RAD-I-part2.jsonl (then part3 and so on).
```

## B007-RAD-I

Radiology, images.
Jobs: RAD-I021, RAD-I022, RAD-I023, RAD-I024. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B007-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B007-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I021: TOPIC "Genitourinary imaging", COUNT 10
  - FILE RAD-I022: TOPIC "Neuroradiology: brain CT and MRI", COUNT 10
  - FILE RAD-I023: TOPIC "Spine imaging", COUNT 10
  - FILE RAD-I024: TOPIC "Musculoskeletal imaging and bone tumours", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B007-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B007-RAD-I-part2.jsonl (then part3 and so on).
```

## B008-RAD-I

Radiology, images.
Jobs: RAD-I025, RAD-I026, RAD-I027, RAD-I028. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B008-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B008-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I025: TOPIC "Paediatric radiology", COUNT 10
  - FILE RAD-I026: TOPIC "Obstetric and gynaecological ultrasound", COUNT 10
  - FILE RAD-I027: TOPIC "Interventional radiology", COUNT 10
  - FILE RAD-I028: TOPIC "Radiotherapy basics", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B008-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B008-RAD-I-part2.jsonl (then part3 and so on).
```

## B009-RAD-I

Radiology, images.
Jobs: RAD-I029, RAD-I030, RAD-I031, RAD-I032. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B009-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B009-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I029: TOPIC "Nuclear medicine scans", COUNT 10
  - FILE RAD-I030: TOPIC "Radiation physics and protection", COUNT 10
  - FILE RAD-I031: TOPIC "Imaging modalities: X-ray, CT, MRI, ultrasound", COUNT 10
  - FILE RAD-I032: TOPIC "Contrast agents and reactions", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B009-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B009-RAD-I-part2.jsonl (then part3 and so on).
```

## B010-RAD-I

Radiology, images.
Jobs: RAD-I033, RAD-I034, RAD-I035, RAD-I036. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B010-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B010-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I033: TOPIC "Chest X-ray signs", COUNT 10
  - FILE RAD-I034: TOPIC "Lung and pleura imaging", COUNT 10
  - FILE RAD-I035: TOPIC "Cardiac and vascular imaging", COUNT 10
  - FILE RAD-I036: TOPIC "GI tract imaging and barium signs", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B010-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B010-RAD-I-part2.jsonl (then part3 and so on).
```

## B011-RAD-I

Radiology, images.
Jobs: RAD-I037, RAD-I038, RAD-I039, RAD-I040. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B011-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B011-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I037: TOPIC "Hepatobiliary and pancreatic imaging", COUNT 10
  - FILE RAD-I038: TOPIC "Genitourinary imaging", COUNT 10
  - FILE RAD-I039: TOPIC "Neuroradiology: brain CT and MRI", COUNT 10
  - FILE RAD-I040: TOPIC "Spine imaging", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B011-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B011-RAD-I-part2.jsonl (then part3 and so on).
```

## B012-RAD-I

Radiology, images.
Jobs: RAD-I041, RAD-I042, RAD-I043, RAD-I044. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B012-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B012-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I041: TOPIC "Musculoskeletal imaging and bone tumours", COUNT 10
  - FILE RAD-I042: TOPIC "Paediatric radiology", COUNT 10
  - FILE RAD-I043: TOPIC "Obstetric and gynaecological ultrasound", COUNT 10
  - FILE RAD-I044: TOPIC "Interventional radiology", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B012-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B012-RAD-I-part2.jsonl (then part3 and so on).
```

## B013-RAD-I

Radiology, images.
Jobs: RAD-I045, RAD-I046, RAD-I047, RAD-I048. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B013-RAD-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B013-RAD-I
SUBJECT: Radiology
JOBS (do all of them, in this order):
  - FILE RAD-I045: TOPIC "Radiotherapy basics", COUNT 10
  - FILE RAD-I046: TOPIC "Nuclear medicine scans", COUNT 10
  - FILE RAD-I047: TOPIC "Radiation physics and protection", COUNT 10
  - FILE RAD-I048: TOPIC "Imaging modalities: X-ray, CT, MRI, ultrasound", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Radiology",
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
1. Create one downloadable file named B013-RAD-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B013-RAD-I-part2.jsonl (then part3 and so on).
```

## B014-PSY-R

Psychiatry, new concepts.
Jobs: PSY-R001, PSY-R002, PSY-R003, PSY-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B014-PSY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B014-PSY-R
SUBJECT: Psychiatry
JOBS (do all of them, in this order):
  - FILE PSY-R001: TOPIC "Psychopathology: signs and symptoms", COUNT 15
  - FILE PSY-R002: TOPIC "Schizophrenia and other psychoses", COUNT 15
  - FILE PSY-R003: TOPIC "Mood disorders", COUNT 15
  - FILE PSY-R004: TOPIC "Anxiety, OCD and trauma-related disorders", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
ADHD (attention-deficit hyperactivity)
Alcohol use disorder (AUD)
Alcohol withdrawal (delirium tremens)
Autism spectrum disorder (ASD)
Beck's cognitive triad
Bipolar disorder
Borderline personality disorder
Cannabis
Capgras syndrome
Catatonia
Cognitive screening (MMSE, MoCA)
Conduct disorder
Defence mechanisms
Delirium
Dissociative amnesia (fugue)
Eating disorders (anorexia, bulimia)
Electroconvulsive therapy (ECT)
Extrapyramidal side effects (EPS)
Factitious disorder
Illusion (perceptual disturbance)
Major depressive disorder (MDD)
Mirtazapine
Neuroleptic malignant syndrome (NMS)
Obsessive-compulsive disorder (OCD)
Panic disorder
Pimavanserin
Post-traumatic stress disorder (PTSD)
Postpartum psychosis
Premature ejaculation
Schizophrenia
Sleep terrors (pavor nocturnus)
Systematic desensitisation
Tangentiality
Tourette syndrome

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Psychiatry",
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
1. Create one downloadable file named B014-PSY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B014-PSY-R-part2.jsonl (then part3 and so on).
```

## B015-PSY-R

Psychiatry, new concepts.
Jobs: PSY-R005, PSY-R006, PSY-R007, PSY-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B015-PSY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B015-PSY-R
SUBJECT: Psychiatry
JOBS (do all of them, in this order):
  - FILE PSY-R005: TOPIC "Somatic symptom and dissociative disorders", COUNT 15
  - FILE PSY-R006: TOPIC "Alcohol use disorders", COUNT 15
  - FILE PSY-R007: TOPIC "Opioid, cannabis and other substance use", COUNT 15
  - FILE PSY-R008: TOPIC "Personality disorders", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
ADHD (attention-deficit hyperactivity)
Alcohol use disorder (AUD)
Alcohol withdrawal (delirium tremens)
Autism spectrum disorder (ASD)
Beck's cognitive triad
Bipolar disorder
Borderline personality disorder
Cannabis
Capgras syndrome
Catatonia
Cognitive screening (MMSE, MoCA)
Conduct disorder
Defence mechanisms
Delirium
Dissociative amnesia (fugue)
Eating disorders (anorexia, bulimia)
Electroconvulsive therapy (ECT)
Extrapyramidal side effects (EPS)
Factitious disorder
Illusion (perceptual disturbance)
Major depressive disorder (MDD)
Mirtazapine
Neuroleptic malignant syndrome (NMS)
Obsessive-compulsive disorder (OCD)
Panic disorder
Pimavanserin
Post-traumatic stress disorder (PTSD)
Postpartum psychosis
Premature ejaculation
Schizophrenia
Sleep terrors (pavor nocturnus)
Systematic desensitisation
Tangentiality
Tourette syndrome

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Psychiatry",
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
1. Create one downloadable file named B015-PSY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B015-PSY-R-part2.jsonl (then part3 and so on).
```

## B016-PSY-R

Psychiatry, new concepts.
Jobs: PSY-R009, PSY-R010, PSY-R011, PSY-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B016-PSY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B016-PSY-R
SUBJECT: Psychiatry
JOBS (do all of them, in this order):
  - FILE PSY-R009: TOPIC "Child psychiatry: ADHD, autism, intellectual disability", COUNT 15
  - FILE PSY-R010: TOPIC "Eating and sleep disorders", COUNT 15
  - FILE PSY-R011: TOPIC "Sexual dysfunction and gender", COUNT 15
  - FILE PSY-R012: TOPIC "Delirium and dementia", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
ADHD (attention-deficit hyperactivity)
Alcohol use disorder (AUD)
Alcohol withdrawal (delirium tremens)
Autism spectrum disorder (ASD)
Beck's cognitive triad
Bipolar disorder
Borderline personality disorder
Cannabis
Capgras syndrome
Catatonia
Cognitive screening (MMSE, MoCA)
Conduct disorder
Defence mechanisms
Delirium
Dissociative amnesia (fugue)
Eating disorders (anorexia, bulimia)
Electroconvulsive therapy (ECT)
Extrapyramidal side effects (EPS)
Factitious disorder
Illusion (perceptual disturbance)
Major depressive disorder (MDD)
Mirtazapine
Neuroleptic malignant syndrome (NMS)
Obsessive-compulsive disorder (OCD)
Panic disorder
Pimavanserin
Post-traumatic stress disorder (PTSD)
Postpartum psychosis
Premature ejaculation
Schizophrenia
Sleep terrors (pavor nocturnus)
Systematic desensitisation
Tangentiality
Tourette syndrome

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Psychiatry",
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
1. Create one downloadable file named B016-PSY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B016-PSY-R-part2.jsonl (then part3 and so on).
```

## B017-PSY-R

Psychiatry, new concepts.
Jobs: PSY-R013. About 42 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B017-PSY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B017-PSY-R
SUBJECT: Psychiatry
JOBS (do all of them, in this order):
  - FILE PSY-R013: TOPIC "Antipsychotics", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
ADHD (attention-deficit hyperactivity)
Alcohol use disorder (AUD)
Alcohol withdrawal (delirium tremens)
Autism spectrum disorder (ASD)
Beck's cognitive triad
Bipolar disorder
Borderline personality disorder
Cannabis
Capgras syndrome
Catatonia
Cognitive screening (MMSE, MoCA)
Conduct disorder
Defence mechanisms
Delirium
Dissociative amnesia (fugue)
Eating disorders (anorexia, bulimia)
Electroconvulsive therapy (ECT)
Extrapyramidal side effects (EPS)
Factitious disorder
Illusion (perceptual disturbance)
Major depressive disorder (MDD)
Mirtazapine
Neuroleptic malignant syndrome (NMS)
Obsessive-compulsive disorder (OCD)
Panic disorder
Pimavanserin
Post-traumatic stress disorder (PTSD)
Postpartum psychosis
Premature ejaculation
Schizophrenia
Sleep terrors (pavor nocturnus)
Systematic desensitisation
Tangentiality
Tourette syndrome

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Psychiatry",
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
1. Create one downloadable file named B017-PSY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B017-PSY-R-part2.jsonl (then part3 and so on).
```

## B018-PSY-D

Psychiatry, go deeper.
Jobs: PSY-D014, PSY-D015, PSY-D016, PSY-D017. About 95 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B018-PSY-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B018-PSY-D
SUBJECT: Psychiatry
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PSY-D014: 10 concepts
     - Bipolar disorder
     - Cognitive screening (MMSE, MoCA)
     - Tourette syndrome
     - Beck's cognitive triad
     - Borderline personality disorder
     - Cannabis
     - Capgras syndrome
     - Catatonia
     - Conduct disorder
     - Defence mechanisms
  - FILE PSY-D015: 10 concepts
     - Dissociative amnesia (fugue)
     - Eating disorders (anorexia, bulimia)
     - Electroconvulsive therapy (ECT)
     - Illusion (perceptual disturbance)
     - Mirtazapine
     - Panic disorder
     - Pimavanserin
     - Postpartum psychosis
     - Premature ejaculation
     - Sleep terrors (pavor nocturnus)
  - FILE PSY-D016: 10 concepts
     - Systematic desensitisation
     - Tangentiality
     - ADHD (attention-deficit hyperactivity)
     - Delirium
     - Factitious disorder
     - Major depressive disorder (MDD)
     - Obsessive-compulsive disorder (OCD)
     - Post-traumatic stress disorder (PTSD)
     - Alcohol use disorder (AUD)
     - Alcohol withdrawal (delirium tremens)
  - FILE PSY-D017: 4 concepts
     - Autism spectrum disorder (ASD)
     - Neuroleptic malignant syndrome (NMS)
     - Schizophrenia
     - Extrapyramidal side effects (EPS)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Psychiatry",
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
1. Create one downloadable file named B018-PSY-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B018-PSY-D-part2.jsonl (then part3 and so on).
```

## B019-ANA-R

Anaesthesia, new concepts.
Jobs: ANA-R001, ANA-R002, ANA-R003, ANA-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B019-ANA-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B019-ANA-R
SUBJECT: Anaesthesia
JOBS (do all of them, in this order):
  - FILE ANA-R001: TOPIC "Preoperative assessment and ASA grading", COUNT 15
  - FILE ANA-R002: TOPIC "Airway assessment and management", COUNT 15
  - FILE ANA-R003: TOPIC "Inhalational agents", COUNT 15
  - FILE ANA-R004: TOPIC "Intravenous induction agents", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Air embolism
Antisialagogues (glycopyrrolate)
ASA physical status classification
Breathing circuits and soda lime
Capnography (ETCO2)
Cardiac arrest and CPR
Dexmedetomidine
Difficult airway
Inhalational agents and N2O
IV induction agents
Local anaesthetic toxicity (LAST)
Malignant hyperthermia (MH)
Neuraxial block (spinal and epidural)
Non-depolarising NMBs and sugammadex
Opioids (fentanyl, WHO ladder)
Oxygen delivery and cylinders
Preoperative fasting (NPO)
Pudendal nerve block
Succinylcholine (suxamethonium)
Vasoplegic shock
Ventilator high-pressure alarm

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anaesthesia",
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
1. Create one downloadable file named B019-ANA-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B019-ANA-R-part2.jsonl (then part3 and so on).
```

## B020-ANA-R

Anaesthesia, new concepts.
Jobs: ANA-R005, ANA-R006, ANA-R007, ANA-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B020-ANA-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B020-ANA-R
SUBJECT: Anaesthesia
JOBS (do all of them, in this order):
  - FILE ANA-R005: TOPIC "Opioids and analgesia", COUNT 15
  - FILE ANA-R006: TOPIC "Neuromuscular blockers and reversal", COUNT 15
  - FILE ANA-R007: TOPIC "Local anaesthetics", COUNT 15
  - FILE ANA-R008: TOPIC "Spinal and epidural anaesthesia", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Air embolism
Antisialagogues (glycopyrrolate)
ASA physical status classification
Breathing circuits and soda lime
Capnography (ETCO2)
Cardiac arrest and CPR
Dexmedetomidine
Difficult airway
Inhalational agents and N2O
IV induction agents
Local anaesthetic toxicity (LAST)
Malignant hyperthermia (MH)
Neuraxial block (spinal and epidural)
Non-depolarising NMBs and sugammadex
Opioids (fentanyl, WHO ladder)
Oxygen delivery and cylinders
Preoperative fasting (NPO)
Pudendal nerve block
Succinylcholine (suxamethonium)
Vasoplegic shock
Ventilator high-pressure alarm

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anaesthesia",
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
1. Create one downloadable file named B020-ANA-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B020-ANA-R-part2.jsonl (then part3 and so on).
```

## B021-ANA-R

Anaesthesia, new concepts.
Jobs: ANA-R009, ANA-R010, ANA-R011, ANA-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B021-ANA-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B021-ANA-R
SUBJECT: Anaesthesia
JOBS (do all of them, in this order):
  - FILE ANA-R009: TOPIC "Peripheral nerve blocks", COUNT 15
  - FILE ANA-R010: TOPIC "Monitoring in anaesthesia", COUNT 15
  - FILE ANA-R011: TOPIC "Anaesthesia machine and breathing circuits", COUNT 15
  - FILE ANA-R012: TOPIC "Oxygen therapy and mechanical ventilation", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Air embolism
Antisialagogues (glycopyrrolate)
ASA physical status classification
Breathing circuits and soda lime
Capnography (ETCO2)
Cardiac arrest and CPR
Dexmedetomidine
Difficult airway
Inhalational agents and N2O
IV induction agents
Local anaesthetic toxicity (LAST)
Malignant hyperthermia (MH)
Neuraxial block (spinal and epidural)
Non-depolarising NMBs and sugammadex
Opioids (fentanyl, WHO ladder)
Oxygen delivery and cylinders
Preoperative fasting (NPO)
Pudendal nerve block
Succinylcholine (suxamethonium)
Vasoplegic shock
Ventilator high-pressure alarm

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anaesthesia",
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
1. Create one downloadable file named B021-ANA-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B021-ANA-R-part2.jsonl (then part3 and so on).
```

## B022-ANA-R

Anaesthesia, new concepts.
Jobs: ANA-R013, ANA-R014. About 84 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B022-ANA-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B022-ANA-R
SUBJECT: Anaesthesia
JOBS (do all of them, in this order):
  - FILE ANA-R013: TOPIC "Fluids, electrolytes and blood transfusion", COUNT 15
  - FILE ANA-R014: TOPIC "CPR, BLS and ACLS", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Air embolism
Antisialagogues (glycopyrrolate)
ASA physical status classification
Breathing circuits and soda lime
Capnography (ETCO2)
Cardiac arrest and CPR
Dexmedetomidine
Difficult airway
Inhalational agents and N2O
IV induction agents
Local anaesthetic toxicity (LAST)
Malignant hyperthermia (MH)
Neuraxial block (spinal and epidural)
Non-depolarising NMBs and sugammadex
Opioids (fentanyl, WHO ladder)
Oxygen delivery and cylinders
Preoperative fasting (NPO)
Pudendal nerve block
Succinylcholine (suxamethonium)
Vasoplegic shock
Ventilator high-pressure alarm

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anaesthesia",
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
1. Create one downloadable file named B022-ANA-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B022-ANA-R-part2.jsonl (then part3 and so on).
```

## B023-ANA-D

Anaesthesia, go deeper.
Jobs: ANA-D015, ANA-D016, ANA-D017. About 59 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B023-ANA-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B023-ANA-D
SUBJECT: Anaesthesia
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ANA-D015: 10 concepts
     - Antisialagogues (glycopyrrolate)
     - ASA physical status classification
     - Breathing circuits and soda lime
     - Dexmedetomidine
     - Oxygen delivery and cylinders
     - Preoperative fasting (NPO)
     - Vasoplegic shock
     - Ventilator high-pressure alarm
     - Air embolism
     - Capnography (ETCO2)
  - FILE ANA-D016: 10 concepts
     - Opioids (fentanyl, WHO ladder)
     - Pudendal nerve block
     - Cardiac arrest and CPR
     - Difficult airway
     - Non-depolarising NMBs and sugammadex
     - Local anaesthetic toxicity (LAST)
     - Neuraxial block (spinal and epidural)
     - Inhalational agents and N2O
     - Succinylcholine (suxamethonium)
     - IV induction agents
  - FILE ANA-D017: 1 concepts
     - Malignant hyperthermia (MH)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anaesthesia",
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
1. Create one downloadable file named B023-ANA-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B023-ANA-D-part2.jsonl (then part3 and so on).
```

## B024-DER-R

Dermatology, new concepts.
Jobs: DER-R001, DER-R002, DER-R003, DER-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B024-DER-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B024-DER-R
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-R001: TOPIC "Skin structure and lesion terminology", COUNT 15
  - FILE DER-R002: TOPIC "Bacterial skin infections", COUNT 15
  - FILE DER-R003: TOPIC "Leprosy", COUNT 15
  - FILE DER-R004: TOPIC "Fungal infections", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acanthosis nigricans
Acrodermatitis enteropathica
Allergic contact dermatitis
Alopecia areata
Atopic dermatitis
Basal cell carcinoma (BCC)
Bullous pemphigoid
Chancroid
Contact dermatitis
Cutaneous larva migrans
Dermatitis herpetiformis
Donovanosis (granuloma inguinale)
DRESS syndrome
Dystrophic epidermolysis bullosa
Erythema multiforme
Erythema nodosum (EN)
Erythema nodosum leprosum (ENL)
Erythema toxicum neonatorum
Erythrasma
Fixed drug eruption
Herpes zoster
Hidradenitis suppurativa
Hot-tub folliculitis
Impetigo
Leprosy (Hansen disease)
Leprosy reactions (type 1 and 2)
Lichen planus
Lupus vulgaris
Malignant melanoma
Molluscum contagiosum
Mycoplasma-induced rash (MIRM)
Mycosis fungoides
Pemphigus vulgaris
Pityriasis rosea
Pityriasis versicolor
Psoriasis
Pyoderma gangrenosum
Scabies
Scalded skin syndrome (SSSS)
Seborrheic keratosis
SJS and toxic epidermal necrolysis
Sporotrichosis
Tinea (dermatophytosis)
Tuberous sclerosis (TSC)
Urticaria pigmentosa (mastocytosis)
Vitiligo
Yaws (endemic treponematoses)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B024-DER-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B024-DER-R-part2.jsonl (then part3 and so on).
```

## B025-DER-R

Dermatology, new concepts.
Jobs: DER-R005, DER-R006, DER-R007. About 126 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B025-DER-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B025-DER-R
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-R005: TOPIC "Viral skin infections", COUNT 15
  - FILE DER-R006: TOPIC "Scabies and pediculosis", COUNT 15
  - FILE DER-R007: TOPIC "Sexually transmitted infections", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acanthosis nigricans
Acrodermatitis enteropathica
Allergic contact dermatitis
Alopecia areata
Atopic dermatitis
Basal cell carcinoma (BCC)
Bullous pemphigoid
Chancroid
Contact dermatitis
Cutaneous larva migrans
Dermatitis herpetiformis
Donovanosis (granuloma inguinale)
DRESS syndrome
Dystrophic epidermolysis bullosa
Erythema multiforme
Erythema nodosum (EN)
Erythema nodosum leprosum (ENL)
Erythema toxicum neonatorum
Erythrasma
Fixed drug eruption
Herpes zoster
Hidradenitis suppurativa
Hot-tub folliculitis
Impetigo
Leprosy (Hansen disease)
Leprosy reactions (type 1 and 2)
Lichen planus
Lupus vulgaris
Malignant melanoma
Molluscum contagiosum
Mycoplasma-induced rash (MIRM)
Mycosis fungoides
Pemphigus vulgaris
Pityriasis rosea
Pityriasis versicolor
Psoriasis
Pyoderma gangrenosum
Scabies
Scalded skin syndrome (SSSS)
Seborrheic keratosis
SJS and toxic epidermal necrolysis
Sporotrichosis
Tinea (dermatophytosis)
Tuberous sclerosis (TSC)
Urticaria pigmentosa (mastocytosis)
Vitiligo
Yaws (endemic treponematoses)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B025-DER-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B025-DER-R-part2.jsonl (then part3 and so on).
```

## B026-DER-D

Dermatology, go deeper.
Jobs: DER-D008, DER-D009, DER-D010, DER-D011. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B026-DER-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B026-DER-D
SUBJECT: Dermatology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE DER-D008: 10 concepts
     - Acanthosis nigricans
     - Donovanosis (granuloma inguinale)
     - Hot-tub folliculitis
     - Mycosis fungoides
     - Pyoderma gangrenosum
     - Alopecia areata
     - Atopic dermatitis
     - Contact dermatitis
     - Cutaneous larva migrans
     - DRESS syndrome
  - FILE DER-D009: 10 concepts
     - Dystrophic epidermolysis bullosa
     - Erythema multiforme
     - Erythema nodosum (EN)
     - Erythema toxicum neonatorum
     - Erythrasma
     - Fixed drug eruption
     - Herpes zoster
     - Hidradenitis suppurativa
     - Impetigo
     - Leprosy reactions (type 1 and 2)
  - FILE DER-D010: 10 concepts
     - Lupus vulgaris
     - Mycoplasma-induced rash (MIRM)
     - Scalded skin syndrome (SSSS)
     - Seborrheic keratosis
     - Tuberous sclerosis (TSC)
     - Urticaria pigmentosa (mastocytosis)
     - Yaws (endemic treponematoses)
     - Acrodermatitis enteropathica
     - Allergic contact dermatitis
     - Basal cell carcinoma (BCC)
  - FILE DER-D011: 10 concepts
     - Bullous pemphigoid
     - Chancroid
     - Dermatitis herpetiformis
     - Molluscum contagiosum
     - Pityriasis rosea
     - Pityriasis versicolor
     - Sporotrichosis
     - Vitiligo
     - Erythema nodosum leprosum (ENL)
     - Lichen planus

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B026-DER-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B026-DER-D-part2.jsonl (then part3 and so on).
```

## B027-DER-D

Dermatology, go deeper.
Jobs: DER-D012. About 20 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B027-DER-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B027-DER-D
SUBJECT: Dermatology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE DER-D012: 7 concepts
     - Malignant melanoma
     - SJS and toxic epidermal necrolysis
     - Pemphigus vulgaris
     - Scabies
     - Tinea (dermatophytosis)
     - Leprosy (Hansen disease)
     - Psoriasis

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B027-DER-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B027-DER-D-part2.jsonl (then part3 and so on).
```

## B028-DER-I

Dermatology, images.
Jobs: DER-I013, DER-I014, DER-I015, DER-I016. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B028-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B028-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I013: TOPIC "Skin structure and lesion terminology", COUNT 10
  - FILE DER-I014: TOPIC "Bacterial skin infections", COUNT 10
  - FILE DER-I015: TOPIC "Leprosy", COUNT 10
  - FILE DER-I016: TOPIC "Fungal infections", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B028-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B028-DER-I-part2.jsonl (then part3 and so on).
```

## B029-DER-I

Dermatology, images.
Jobs: DER-I017, DER-I018, DER-I019, DER-I020. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B029-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B029-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I017: TOPIC "Viral skin infections", COUNT 10
  - FILE DER-I018: TOPIC "Scabies and pediculosis", COUNT 10
  - FILE DER-I019: TOPIC "Sexually transmitted infections", COUNT 10
  - FILE DER-I020: TOPIC "Eczema and dermatitis", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B029-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B029-DER-I-part2.jsonl (then part3 and so on).
```

## B030-DER-I

Dermatology, images.
Jobs: DER-I021, DER-I022, DER-I023, DER-I024. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B030-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B030-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I021: TOPIC "Psoriasis and papulosquamous disorders", COUNT 10
  - FILE DER-I022: TOPIC "Vesiculobullous disorders", COUNT 10
  - FILE DER-I023: TOPIC "Pigmentary disorders", COUNT 10
  - FILE DER-I024: TOPIC "Acne and rosacea", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B030-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B030-DER-I-part2.jsonl (then part3 and so on).
```

## B031-DER-I

Dermatology, images.
Jobs: DER-I025, DER-I026, DER-I027, DER-I028. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B031-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B031-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I025: TOPIC "Hair and nail disorders", COUNT 10
  - FILE DER-I026: TOPIC "Genodermatoses", COUNT 10
  - FILE DER-I027: TOPIC "Drug reactions: SJS/TEN and others", COUNT 10
  - FILE DER-I028: TOPIC "Cutaneous signs of systemic disease", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B031-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B031-DER-I-part2.jsonl (then part3 and so on).
```

## B032-DER-I

Dermatology, images.
Jobs: DER-I029, DER-I030, DER-I031, DER-I032. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B032-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B032-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I029: TOPIC "Skin tumours", COUNT 10
  - FILE DER-I030: TOPIC "Dermatological therapy", COUNT 10
  - FILE DER-I031: TOPIC "Skin structure and lesion terminology", COUNT 10
  - FILE DER-I032: TOPIC "Bacterial skin infections", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B032-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B032-DER-I-part2.jsonl (then part3 and so on).
```

## B033-DER-I

Dermatology, images.
Jobs: DER-I033, DER-I034, DER-I035, DER-I036. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B033-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B033-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I033: TOPIC "Leprosy", COUNT 10
  - FILE DER-I034: TOPIC "Fungal infections", COUNT 10
  - FILE DER-I035: TOPIC "Viral skin infections", COUNT 10
  - FILE DER-I036: TOPIC "Scabies and pediculosis", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B033-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B033-DER-I-part2.jsonl (then part3 and so on).
```

## B034-DER-I

Dermatology, images.
Jobs: DER-I037, DER-I038, DER-I039, DER-I040. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B034-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B034-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I037: TOPIC "Sexually transmitted infections", COUNT 10
  - FILE DER-I038: TOPIC "Eczema and dermatitis", COUNT 10
  - FILE DER-I039: TOPIC "Psoriasis and papulosquamous disorders", COUNT 10
  - FILE DER-I040: TOPIC "Vesiculobullous disorders", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B034-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B034-DER-I-part2.jsonl (then part3 and so on).
```

## B035-DER-I

Dermatology, images.
Jobs: DER-I041. About 7 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B035-DER-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B035-DER-I
SUBJECT: Dermatology
JOBS (do all of them, in this order):
  - FILE DER-I041: TOPIC "Pigmentary disorders", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Dermatology",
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
1. Create one downloadable file named B035-DER-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B035-DER-I-part2.jsonl (then part3 and so on).
```

## B036-ENT-R

ENT, new concepts.
Jobs: ENT-R001, ENT-R002, ENT-R003, ENT-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B036-ENT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B036-ENT-R
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-R001: TOPIC "Ear anatomy and physiology", COUNT 15
  - FILE ENT-R002: TOPIC "Hearing tests and audiology", COUNT 15
  - FILE ENT-R003: TOPIC "External ear disorders", COUNT 15
  - FILE ENT-R004: TOPIC "Otitis media and its complications", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acoustic neuroma
Acute epiglottitis
Acute otitis media (AOM)
Antrochoanal polyp
Atrophic rhinitis (ozaena)
BPPV (benign positional vertigo)
Cholesteatoma
Chronic suppurative otitis media
Congenital neck swellings
CSF rhinorrhea
Eagle syndrome
Epistaxis
Facial nerve palsy (Bell palsy)
Frey syndrome
Glomus tympanicum (paraganglioma)
Inverted papilloma
Juvenile nasopharyngeal angiofibroma
Laryngeal carcinoma
Laryngeal nerve injury (RLN, SLN)
Laryngeal papillomatosis (RRP)
Laryngomalacia
Lemierre syndrome
Ludwig angina
Meniere disease
Nasal septal haematoma
Nasopharyngeal carcinoma (NPC)
Newborn hearing screening
Osteomeatal complex
Otitis externa (malignant, fungal)
Otosclerosis
Palatine tonsil
Peritonsillar abscess (quinsy)
Pleomorphic adenoma
Plummer-Vinson syndrome
Retropharyngeal abscess
Rhinoscleroma
Rinne and Weber tests
Sudden sensorineural hearing loss
Tracheostomy
Tullio phenomenon
Tympanometry
Vincent angina (trench mouth)
Vocal nodules (singer's nodes)
Zenker diverticulum

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B036-ENT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B036-ENT-R-part2.jsonl (then part3 and so on).
```

## B037-ENT-R

ENT, new concepts.
Jobs: ENT-R005, ENT-R006, ENT-R007, ENT-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B037-ENT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B037-ENT-R
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-R005: TOPIC "Otosclerosis", COUNT 15
  - FILE ENT-R006: TOPIC "Inner ear, vertigo and tinnitus", COUNT 15
  - FILE ENT-R007: TOPIC "Facial nerve", COUNT 15
  - FILE ENT-R008: TOPIC "Nose and paranasal sinus anatomy", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acoustic neuroma
Acute epiglottitis
Acute otitis media (AOM)
Antrochoanal polyp
Atrophic rhinitis (ozaena)
BPPV (benign positional vertigo)
Cholesteatoma
Chronic suppurative otitis media
Congenital neck swellings
CSF rhinorrhea
Eagle syndrome
Epistaxis
Facial nerve palsy (Bell palsy)
Frey syndrome
Glomus tympanicum (paraganglioma)
Inverted papilloma
Juvenile nasopharyngeal angiofibroma
Laryngeal carcinoma
Laryngeal nerve injury (RLN, SLN)
Laryngeal papillomatosis (RRP)
Laryngomalacia
Lemierre syndrome
Ludwig angina
Meniere disease
Nasal septal haematoma
Nasopharyngeal carcinoma (NPC)
Newborn hearing screening
Osteomeatal complex
Otitis externa (malignant, fungal)
Otosclerosis
Palatine tonsil
Peritonsillar abscess (quinsy)
Pleomorphic adenoma
Plummer-Vinson syndrome
Retropharyngeal abscess
Rhinoscleroma
Rinne and Weber tests
Sudden sensorineural hearing loss
Tracheostomy
Tullio phenomenon
Tympanometry
Vincent angina (trench mouth)
Vocal nodules (singer's nodes)
Zenker diverticulum

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B037-ENT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B037-ENT-R-part2.jsonl (then part3 and so on).
```

## B038-ENT-R

ENT, new concepts.
Jobs: ENT-R009, ENT-R010, ENT-R011, ENT-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B038-ENT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B038-ENT-R
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-R009: TOPIC "Sinusitis", COUNT 15
  - FILE ENT-R010: TOPIC "Epistaxis", COUNT 15
  - FILE ENT-R011: TOPIC "Nasal polyps and sinonasal tumours", COUNT 15
  - FILE ENT-R012: TOPIC "Tonsils, adenoids and pharyngeal abscesses", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acoustic neuroma
Acute epiglottitis
Acute otitis media (AOM)
Antrochoanal polyp
Atrophic rhinitis (ozaena)
BPPV (benign positional vertigo)
Cholesteatoma
Chronic suppurative otitis media
Congenital neck swellings
CSF rhinorrhea
Eagle syndrome
Epistaxis
Facial nerve palsy (Bell palsy)
Frey syndrome
Glomus tympanicum (paraganglioma)
Inverted papilloma
Juvenile nasopharyngeal angiofibroma
Laryngeal carcinoma
Laryngeal nerve injury (RLN, SLN)
Laryngeal papillomatosis (RRP)
Laryngomalacia
Lemierre syndrome
Ludwig angina
Meniere disease
Nasal septal haematoma
Nasopharyngeal carcinoma (NPC)
Newborn hearing screening
Osteomeatal complex
Otitis externa (malignant, fungal)
Otosclerosis
Palatine tonsil
Peritonsillar abscess (quinsy)
Pleomorphic adenoma
Plummer-Vinson syndrome
Retropharyngeal abscess
Rhinoscleroma
Rinne and Weber tests
Sudden sensorineural hearing loss
Tracheostomy
Tullio phenomenon
Tympanometry
Vincent angina (trench mouth)
Vocal nodules (singer's nodes)
Zenker diverticulum

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B038-ENT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B038-ENT-R-part2.jsonl (then part3 and so on).
```

## B039-ENT-R

ENT, new concepts.
Jobs: ENT-R013, ENT-R014, ENT-R015, ENT-R016. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B039-ENT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B039-ENT-R
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-R013: TOPIC "Nasopharynx: angiofibroma and carcinoma", COUNT 15
  - FILE ENT-R014: TOPIC "Larynx anatomy and benign disorders", COUNT 15
  - FILE ENT-R015: TOPIC "Laryngeal cancer", COUNT 15
  - FILE ENT-R016: TOPIC "Airway and tracheostomy", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acoustic neuroma
Acute epiglottitis
Acute otitis media (AOM)
Antrochoanal polyp
Atrophic rhinitis (ozaena)
BPPV (benign positional vertigo)
Cholesteatoma
Chronic suppurative otitis media
Congenital neck swellings
CSF rhinorrhea
Eagle syndrome
Epistaxis
Facial nerve palsy (Bell palsy)
Frey syndrome
Glomus tympanicum (paraganglioma)
Inverted papilloma
Juvenile nasopharyngeal angiofibroma
Laryngeal carcinoma
Laryngeal nerve injury (RLN, SLN)
Laryngeal papillomatosis (RRP)
Laryngomalacia
Lemierre syndrome
Ludwig angina
Meniere disease
Nasal septal haematoma
Nasopharyngeal carcinoma (NPC)
Newborn hearing screening
Osteomeatal complex
Otitis externa (malignant, fungal)
Otosclerosis
Palatine tonsil
Peritonsillar abscess (quinsy)
Pleomorphic adenoma
Plummer-Vinson syndrome
Retropharyngeal abscess
Rhinoscleroma
Rinne and Weber tests
Sudden sensorineural hearing loss
Tracheostomy
Tullio phenomenon
Tympanometry
Vincent angina (trench mouth)
Vocal nodules (singer's nodes)
Zenker diverticulum

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B039-ENT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B039-ENT-R-part2.jsonl (then part3 and so on).
```

## B040-ENT-D

ENT, go deeper.
Jobs: ENT-D017, ENT-D018, ENT-D019, ENT-D020. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B040-ENT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B040-ENT-D
SUBJECT: ENT
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ENT-D017: 10 concepts
     - Antrochoanal polyp
     - Atrophic rhinitis (ozaena)
     - CSF rhinorrhea
     - Eagle syndrome
     - Frey syndrome
     - Glomus tympanicum (paraganglioma)
     - Inverted papilloma
     - Laryngeal papillomatosis (RRP)
     - Lemierre syndrome
     - Nasal septal haematoma
  - FILE ENT-D018: 10 concepts
     - Newborn hearing screening
     - Palatine tonsil
     - Pleomorphic adenoma
     - Plummer-Vinson syndrome
     - Rhinoscleroma
     - Sudden sensorineural hearing loss
     - Tullio phenomenon
     - Tympanometry
     - Vincent angina (trench mouth)
     - Vocal nodules (singer's nodes)
  - FILE ENT-D019: 10 concepts
     - Acute epiglottitis
     - Cholesteatoma
     - Congenital neck swellings
     - Epistaxis
     - Laryngeal nerve injury (RLN, SLN)
     - Laryngomalacia
     - Nasopharyngeal carcinoma (NPC)
     - Osteomeatal complex
     - Peritonsillar abscess (quinsy)
     - Retropharyngeal abscess
  - FILE ENT-D020: 10 concepts
     - Acoustic neuroma
     - Acute otitis media (AOM)
     - BPPV (benign positional vertigo)
     - Chronic suppurative otitis media
     - Juvenile nasopharyngeal angiofibroma
     - Laryngeal carcinoma
     - Otitis externa (malignant, fungal)
     - Otosclerosis
     - Rinne and Weber tests
     - Tracheostomy

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B040-ENT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B040-ENT-D-part2.jsonl (then part3 and so on).
```

## B041-ENT-D

ENT, go deeper.
Jobs: ENT-D021. About 11 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B041-ENT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B041-ENT-D
SUBJECT: ENT
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ENT-D021: 4 concepts
     - Zenker diverticulum
     - Ludwig angina
     - Meniere disease
     - Facial nerve palsy (Bell palsy)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B041-ENT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B041-ENT-D-part2.jsonl (then part3 and so on).
```

## B042-ENT-I

ENT, images.
Jobs: ENT-I022, ENT-I023, ENT-I024, ENT-I025. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B042-ENT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B042-ENT-I
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-I022: TOPIC "Ear anatomy and physiology", COUNT 10
  - FILE ENT-I023: TOPIC "Hearing tests and audiology", COUNT 10
  - FILE ENT-I024: TOPIC "External ear disorders", COUNT 10
  - FILE ENT-I025: TOPIC "Otitis media and its complications", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B042-ENT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B042-ENT-I-part2.jsonl (then part3 and so on).
```

## B043-ENT-I

ENT, images.
Jobs: ENT-I026, ENT-I027, ENT-I028, ENT-I029. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B043-ENT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B043-ENT-I
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-I026: TOPIC "Otosclerosis", COUNT 10
  - FILE ENT-I027: TOPIC "Inner ear, vertigo and tinnitus", COUNT 10
  - FILE ENT-I028: TOPIC "Facial nerve", COUNT 10
  - FILE ENT-I029: TOPIC "Nose and paranasal sinus anatomy", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B043-ENT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B043-ENT-I-part2.jsonl (then part3 and so on).
```

## B044-ENT-I

ENT, images.
Jobs: ENT-I030. About 7 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B044-ENT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B044-ENT-I
SUBJECT: ENT
JOBS (do all of them, in this order):
  - FILE ENT-I030: TOPIC "Sinusitis", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "ENT",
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
1. Create one downloadable file named B044-ENT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B044-ENT-I-part2.jsonl (then part3 and so on).
```

## B045-OPH-R

Ophthalmology, new concepts.
Jobs: OPH-R001, OPH-R002, OPH-R003, OPH-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B045-OPH-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B045-OPH-R
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-R001: TOPIC "Eye anatomy and embryology", COUNT 15
  - FILE OPH-R002: TOPIC "Optics and refraction", COUNT 15
  - FILE OPH-R003: TOPIC "Conjunctiva", COUNT 15
  - FILE OPH-R004: TOPIC "Cornea", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acanthamoeba keratitis
Acute angle-closure glaucoma (AACG)
Age-related macular degeneration (AMD)
Amblyopia
Anterior uveitis (iridocyclitis)
Aqueous humour
Argyll Robertson pupil
Cataract and lens disorders
Cataract surgery complications
Central retinal artery occlusion (CRAO)
Central serous chorioretinopathy (CSCR)
Chalazion
Chemical eye burns
Congenital glaucoma (buphthalmos)
Corneal endothelium
Corneal storage media
Diabetic retinopathy (DR)
Electroretinogram (ERG)
Fungal keratitis
Herpes simplex keratitis (HSV)
Herpes zoster ophthalmicus (HZO)
Horner syndrome
Hypertensive retinopathy
Keratoconus
Mydriatics and cycloplegics
Nasolacrimal duct obstruction
Neovascular glaucoma (NVG)
Ophthalmia neonatorum
Optic neuritis
Orbital blowout fracture
Orbital cellulitis
Papilledema
Primary open-angle glaucoma (POAG)
Refractive errors
Retinal detachment
Retinitis pigmentosa
Retinoblastoma
Retinopathy of prematurity (ROP)
Strabismus (squint)
Sympathetic ophthalmia
Thyroid eye disease (TED)
Trochlear nerve (CN IV) palsy
Vernal keratoconjunctivitis (VKC)
Visual field defects

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B045-OPH-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B045-OPH-R-part2.jsonl (then part3 and so on).
```

## B046-OPH-R

Ophthalmology, new concepts.
Jobs: OPH-R005, OPH-R006, OPH-R007, OPH-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B046-OPH-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B046-OPH-R
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-R005: TOPIC "Sclera and uvea", COUNT 15
  - FILE OPH-R006: TOPIC "Lens and cataract", COUNT 15
  - FILE OPH-R007: TOPIC "Glaucoma", COUNT 15
  - FILE OPH-R008: TOPIC "Diabetic and hypertensive retinopathy", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acanthamoeba keratitis
Acute angle-closure glaucoma (AACG)
Age-related macular degeneration (AMD)
Amblyopia
Anterior uveitis (iridocyclitis)
Aqueous humour
Argyll Robertson pupil
Cataract and lens disorders
Cataract surgery complications
Central retinal artery occlusion (CRAO)
Central serous chorioretinopathy (CSCR)
Chalazion
Chemical eye burns
Congenital glaucoma (buphthalmos)
Corneal endothelium
Corneal storage media
Diabetic retinopathy (DR)
Electroretinogram (ERG)
Fungal keratitis
Herpes simplex keratitis (HSV)
Herpes zoster ophthalmicus (HZO)
Horner syndrome
Hypertensive retinopathy
Keratoconus
Mydriatics and cycloplegics
Nasolacrimal duct obstruction
Neovascular glaucoma (NVG)
Ophthalmia neonatorum
Optic neuritis
Orbital blowout fracture
Orbital cellulitis
Papilledema
Primary open-angle glaucoma (POAG)
Refractive errors
Retinal detachment
Retinitis pigmentosa
Retinoblastoma
Retinopathy of prematurity (ROP)
Strabismus (squint)
Sympathetic ophthalmia
Thyroid eye disease (TED)
Trochlear nerve (CN IV) palsy
Vernal keratoconjunctivitis (VKC)
Visual field defects

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B046-OPH-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B046-OPH-R-part2.jsonl (then part3 and so on).
```

## B047-OPH-R

Ophthalmology, new concepts.
Jobs: OPH-R009, OPH-R010, OPH-R011, OPH-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B047-OPH-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B047-OPH-R
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-R009: TOPIC "Retinal vascular occlusions and detachment", COUNT 15
  - FILE OPH-R010: TOPIC "Retinoblastoma and ocular tumours", COUNT 15
  - FILE OPH-R011: TOPIC "Pupil, optic nerve and visual pathway", COUNT 15
  - FILE OPH-R012: TOPIC "Squint and ocular motility", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acanthamoeba keratitis
Acute angle-closure glaucoma (AACG)
Age-related macular degeneration (AMD)
Amblyopia
Anterior uveitis (iridocyclitis)
Aqueous humour
Argyll Robertson pupil
Cataract and lens disorders
Cataract surgery complications
Central retinal artery occlusion (CRAO)
Central serous chorioretinopathy (CSCR)
Chalazion
Chemical eye burns
Congenital glaucoma (buphthalmos)
Corneal endothelium
Corneal storage media
Diabetic retinopathy (DR)
Electroretinogram (ERG)
Fungal keratitis
Herpes simplex keratitis (HSV)
Herpes zoster ophthalmicus (HZO)
Horner syndrome
Hypertensive retinopathy
Keratoconus
Mydriatics and cycloplegics
Nasolacrimal duct obstruction
Neovascular glaucoma (NVG)
Ophthalmia neonatorum
Optic neuritis
Orbital blowout fracture
Orbital cellulitis
Papilledema
Primary open-angle glaucoma (POAG)
Refractive errors
Retinal detachment
Retinitis pigmentosa
Retinoblastoma
Retinopathy of prematurity (ROP)
Strabismus (squint)
Sympathetic ophthalmia
Thyroid eye disease (TED)
Trochlear nerve (CN IV) palsy
Vernal keratoconjunctivitis (VKC)
Visual field defects

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B047-OPH-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B047-OPH-R-part2.jsonl (then part3 and so on).
```

## B048-OPH-R

Ophthalmology, new concepts.
Jobs: OPH-R013, OPH-R014. About 84 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B048-OPH-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B048-OPH-R
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-R013: TOPIC "Orbit", COUNT 15
  - FILE OPH-R014: TOPIC "Eyelids and lacrimal system", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Acanthamoeba keratitis
Acute angle-closure glaucoma (AACG)
Age-related macular degeneration (AMD)
Amblyopia
Anterior uveitis (iridocyclitis)
Aqueous humour
Argyll Robertson pupil
Cataract and lens disorders
Cataract surgery complications
Central retinal artery occlusion (CRAO)
Central serous chorioretinopathy (CSCR)
Chalazion
Chemical eye burns
Congenital glaucoma (buphthalmos)
Corneal endothelium
Corneal storage media
Diabetic retinopathy (DR)
Electroretinogram (ERG)
Fungal keratitis
Herpes simplex keratitis (HSV)
Herpes zoster ophthalmicus (HZO)
Horner syndrome
Hypertensive retinopathy
Keratoconus
Mydriatics and cycloplegics
Nasolacrimal duct obstruction
Neovascular glaucoma (NVG)
Ophthalmia neonatorum
Optic neuritis
Orbital blowout fracture
Orbital cellulitis
Papilledema
Primary open-angle glaucoma (POAG)
Refractive errors
Retinal detachment
Retinitis pigmentosa
Retinoblastoma
Retinopathy of prematurity (ROP)
Strabismus (squint)
Sympathetic ophthalmia
Thyroid eye disease (TED)
Trochlear nerve (CN IV) palsy
Vernal keratoconjunctivitis (VKC)
Visual field defects

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B048-OPH-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B048-OPH-R-part2.jsonl (then part3 and so on).
```

## B049-OPH-D

Ophthalmology, go deeper.
Jobs: OPH-D015, OPH-D016, OPH-D017, OPH-D018. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B049-OPH-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B049-OPH-D
SUBJECT: Ophthalmology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE OPH-D015: 10 concepts
     - Acanthamoeba keratitis
     - Age-related macular degeneration (AMD)
     - Aqueous humour
     - Cataract surgery complications
     - Central retinal artery occlusion (CRAO)
     - Central serous chorioretinopathy (CSCR)
     - Chalazion
     - Chemical eye burns
     - Congenital glaucoma (buphthalmos)
     - Corneal endothelium
  - FILE OPH-D016: 10 concepts
     - Corneal storage media
     - Electroretinogram (ERG)
     - Herpes zoster ophthalmicus (HZO)
     - Horner syndrome
     - Keratoconus
     - Mydriatics and cycloplegics
     - Nasolacrimal duct obstruction
     - Neovascular glaucoma (NVG)
     - Orbital cellulitis
     - Papilledema
  - FILE OPH-D017: 10 concepts
     - Retinitis pigmentosa
     - Retinopathy of prematurity (ROP)
     - Thyroid eye disease (TED)
     - Trochlear nerve (CN IV) palsy
     - Vernal keratoconjunctivitis (VKC)
     - Visual field defects
     - Amblyopia
     - Argyll Robertson pupil
     - Cataract and lens disorders
     - Hypertensive retinopathy
  - FILE OPH-D018: 10 concepts
     - Ophthalmia neonatorum
     - Optic neuritis
     - Orbital blowout fracture
     - Refractive errors
     - Sympathetic ophthalmia
     - Anterior uveitis (iridocyclitis)
     - Retinal detachment
     - Strabismus (squint)
     - Acute angle-closure glaucoma (AACG)
     - Fungal keratitis

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B049-OPH-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B049-OPH-D-part2.jsonl (then part3 and so on).
```

## B050-OPH-D

Ophthalmology, go deeper.
Jobs: OPH-D019. About 11 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B050-OPH-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B050-OPH-D
SUBJECT: Ophthalmology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE OPH-D019: 4 concepts
     - Herpes simplex keratitis (HSV)
     - Primary open-angle glaucoma (POAG)
     - Retinoblastoma
     - Diabetic retinopathy (DR)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B050-OPH-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B050-OPH-D-part2.jsonl (then part3 and so on).
```

## B051-OPH-I

Ophthalmology, images.
Jobs: OPH-I020, OPH-I021, OPH-I022, OPH-I023. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B051-OPH-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B051-OPH-I
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-I020: TOPIC "Eye anatomy and embryology", COUNT 10
  - FILE OPH-I021: TOPIC "Optics and refraction", COUNT 10
  - FILE OPH-I022: TOPIC "Conjunctiva", COUNT 10
  - FILE OPH-I023: TOPIC "Cornea", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B051-OPH-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B051-OPH-I-part2.jsonl (then part3 and so on).
```

## B052-OPH-I

Ophthalmology, images.
Jobs: OPH-I024, OPH-I025, OPH-I026, OPH-I027. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B052-OPH-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B052-OPH-I
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-I024: TOPIC "Sclera and uvea", COUNT 10
  - FILE OPH-I025: TOPIC "Lens and cataract", COUNT 10
  - FILE OPH-I026: TOPIC "Glaucoma", COUNT 10
  - FILE OPH-I027: TOPIC "Diabetic and hypertensive retinopathy", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B052-OPH-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B052-OPH-I-part2.jsonl (then part3 and so on).
```

## B053-OPH-I

Ophthalmology, images.
Jobs: OPH-I028, OPH-I029, OPH-I030, OPH-I031. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B053-OPH-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B053-OPH-I
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-I028: TOPIC "Retinal vascular occlusions and detachment", COUNT 10
  - FILE OPH-I029: TOPIC "Retinoblastoma and ocular tumours", COUNT 10
  - FILE OPH-I030: TOPIC "Pupil, optic nerve and visual pathway", COUNT 10
  - FILE OPH-I031: TOPIC "Squint and ocular motility", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B053-OPH-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B053-OPH-I-part2.jsonl (then part3 and so on).
```

## B054-OPH-I

Ophthalmology, images.
Jobs: OPH-I032, OPH-I033, OPH-I034, OPH-I035. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B054-OPH-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B054-OPH-I
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-I032: TOPIC "Orbit", COUNT 10
  - FILE OPH-I033: TOPIC "Eyelids and lacrimal system", COUNT 10
  - FILE OPH-I034: TOPIC "Ocular trauma", COUNT 10
  - FILE OPH-I035: TOPIC "Community ophthalmology and national programme", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B054-OPH-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B054-OPH-I-part2.jsonl (then part3 and so on).
```

## B055-OPH-I

Ophthalmology, images.
Jobs: OPH-I036, OPH-I037, OPH-I038, OPH-I039. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B055-OPH-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B055-OPH-I
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-I036: TOPIC "Ocular pharmacology", COUNT 10
  - FILE OPH-I037: TOPIC "Eye anatomy and embryology", COUNT 10
  - FILE OPH-I038: TOPIC "Optics and refraction", COUNT 10
  - FILE OPH-I039: TOPIC "Conjunctiva", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B055-OPH-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B055-OPH-I-part2.jsonl (then part3 and so on).
```

## B056-OPH-I

Ophthalmology, images.
Jobs: OPH-I040. About 7 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B056-OPH-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B056-OPH-I
SUBJECT: Ophthalmology
JOBS (do all of them, in this order):
  - FILE OPH-I040: TOPIC "Cornea", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Ophthalmology",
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
1. Create one downloadable file named B056-OPH-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B056-OPH-I-part2.jsonl (then part3 and so on).
```

## B057-FMT-R

Forensic Medicine, new concepts.
Jobs: FMT-R001, FMT-R002, FMT-R003, FMT-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B057-FMT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B057-FMT-R
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-R001: TOPIC "Legal procedure: BNS, BNSS, BSA and courts", COUNT 15
  - FILE FMT-R002: TOPIC "Medical ethics, consent and negligence", COUNT 15
  - FILE FMT-R003: TOPIC "Identification: age, sex, fingerprints, DNA", COUNT 15
  - FILE FMT-R004: TOPIC "Death and postmortem changes", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Abrin (Abrus precatorius) poisoning
Activated charcoal
Adipocere (saponification)
Age of consent for treatment
Aluminium phosphide poisoning
Amanita (alpha-amanitin) poisoning
Anticholinergic poisoning (datura)
Arsenic poisoning
Benzodiazepine overdose (flumazenil)
Beta-blocker poisoning
Brainstem death (THOA)
Burns: antemortem vs postmortem
Calcium channel blocker overdose
Carbon monoxide poisoning (CO)
Carbon tetrachloride toxicity
Cocaine toxicity
Contusion (bruise) dating
Corrosive acid poisoning
Cyanide poisoning
Dactylography (fingerprints)
Dental age estimation (Gustafson)
Dialysable toxins (I STUMBLE)
Digoxin toxicity
Dimercaprol (BAL)
Dinitrophenol poisoning
Drowning (antemortem)
Dying declaration
Epidemic dropsy (argemone oil)
Fetal age estimation (Haase)
Firearm wounds: range of fire
Fluoroacetate poisoning
Hanging and ligature strangulation
Head injury: skull and brain
Hydrostatic test (lungs)
Inquest (Indian criminal procedure)
Iron poisoning
Isoniazid toxicity
Jamaican vomiting sickness
Lacerated wounds
Lathyrism (kesari dal)
Lead poisoning (plumbism)
Lightning injury
Livor mortis (postmortem lividity)
McNaughton rule (insanity)
Medical confidentiality
Medical termination of pregnancy (MTP)
Mental Healthcare Act 2017
Mercury poisoning
Opioid overdose and naloxone
Organophosphate poisoning
Paracetamol (acetaminophen) poisoning
Paraquat poisoning
Phenol (carbolic acid) poisoning
POCSO Act (child sexual abuse)
Poisoning antidotes (general)
Professional misconduct
Putrefaction (postmortem)
Res ipsa loquitur
Rigor mortis and cadaveric spasm
Salicylate poisoning
Scorpion sting
Snakebite envenoming
Strychnine poisoning
Sulfonylurea toxicity
Tetrodotoxin (TTX)
Thallium poisoning
Time since death (PMI)
Toxic alcohols (methanol, EG)
Toxicology sample preservation
Tricyclic antidepressant (TCA) overdose
Yellow oleander poisoning

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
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
1. Create one downloadable file named B057-FMT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B057-FMT-R-part2.jsonl (then part3 and so on).
```

## B058-FMT-R

Forensic Medicine, new concepts.
Jobs: FMT-R005, FMT-R006, FMT-R007, FMT-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B058-FMT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B058-FMT-R
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-R005: TOPIC "Autopsy", COUNT 15
  - FILE FMT-R006: TOPIC "Mechanical injuries", COUNT 15
  - FILE FMT-R007: TOPIC "Firearm injuries", COUNT 15
  - FILE FMT-R008: TOPIC "Regional injuries", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Abrin (Abrus precatorius) poisoning
Activated charcoal
Adipocere (saponification)
Age of consent for treatment
Aluminium phosphide poisoning
Amanita (alpha-amanitin) poisoning
Anticholinergic poisoning (datura)
Arsenic poisoning
Benzodiazepine overdose (flumazenil)
Beta-blocker poisoning
Brainstem death (THOA)
Burns: antemortem vs postmortem
Calcium channel blocker overdose
Carbon monoxide poisoning (CO)
Carbon tetrachloride toxicity
Cocaine toxicity
Contusion (bruise) dating
Corrosive acid poisoning
Cyanide poisoning
Dactylography (fingerprints)
Dental age estimation (Gustafson)
Dialysable toxins (I STUMBLE)
Digoxin toxicity
Dimercaprol (BAL)
Dinitrophenol poisoning
Drowning (antemortem)
Dying declaration
Epidemic dropsy (argemone oil)
Fetal age estimation (Haase)
Firearm wounds: range of fire
Fluoroacetate poisoning
Hanging and ligature strangulation
Head injury: skull and brain
Hydrostatic test (lungs)
Inquest (Indian criminal procedure)
Iron poisoning
Isoniazid toxicity
Jamaican vomiting sickness
Lacerated wounds
Lathyrism (kesari dal)
Lead poisoning (plumbism)
Lightning injury
Livor mortis (postmortem lividity)
McNaughton rule (insanity)
Medical confidentiality
Medical termination of pregnancy (MTP)
Mental Healthcare Act 2017
Mercury poisoning
Opioid overdose and naloxone
Organophosphate poisoning
Paracetamol (acetaminophen) poisoning
Paraquat poisoning
Phenol (carbolic acid) poisoning
POCSO Act (child sexual abuse)
Poisoning antidotes (general)
Professional misconduct
Putrefaction (postmortem)
Res ipsa loquitur
Rigor mortis and cadaveric spasm
Salicylate poisoning
Scorpion sting
Snakebite envenoming
Strychnine poisoning
Sulfonylurea toxicity
Tetrodotoxin (TTX)
Thallium poisoning
Time since death (PMI)
Toxic alcohols (methanol, EG)
Toxicology sample preservation
Tricyclic antidepressant (TCA) overdose
Yellow oleander poisoning

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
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
1. Create one downloadable file named B058-FMT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B058-FMT-R-part2.jsonl (then part3 and so on).
```

## B059-FMT-R

Forensic Medicine, new concepts.
Jobs: FMT-R009, FMT-R010, FMT-R011, FMT-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B059-FMT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B059-FMT-R
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-R009: TOPIC "Thermal and electrical injuries", COUNT 15
  - FILE FMT-R010: TOPIC "Asphyxial deaths", COUNT 15
  - FILE FMT-R011: TOPIC "Sexual offences and POCSO", COUNT 15
  - FILE FMT-R012: TOPIC "Infanticide and child abuse", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Abrin (Abrus precatorius) poisoning
Activated charcoal
Adipocere (saponification)
Age of consent for treatment
Aluminium phosphide poisoning
Amanita (alpha-amanitin) poisoning
Anticholinergic poisoning (datura)
Arsenic poisoning
Benzodiazepine overdose (flumazenil)
Beta-blocker poisoning
Brainstem death (THOA)
Burns: antemortem vs postmortem
Calcium channel blocker overdose
Carbon monoxide poisoning (CO)
Carbon tetrachloride toxicity
Cocaine toxicity
Contusion (bruise) dating
Corrosive acid poisoning
Cyanide poisoning
Dactylography (fingerprints)
Dental age estimation (Gustafson)
Dialysable toxins (I STUMBLE)
Digoxin toxicity
Dimercaprol (BAL)
Dinitrophenol poisoning
Drowning (antemortem)
Dying declaration
Epidemic dropsy (argemone oil)
Fetal age estimation (Haase)
Firearm wounds: range of fire
Fluoroacetate poisoning
Hanging and ligature strangulation
Head injury: skull and brain
Hydrostatic test (lungs)
Inquest (Indian criminal procedure)
Iron poisoning
Isoniazid toxicity
Jamaican vomiting sickness
Lacerated wounds
Lathyrism (kesari dal)
Lead poisoning (plumbism)
Lightning injury
Livor mortis (postmortem lividity)
McNaughton rule (insanity)
Medical confidentiality
Medical termination of pregnancy (MTP)
Mental Healthcare Act 2017
Mercury poisoning
Opioid overdose and naloxone
Organophosphate poisoning
Paracetamol (acetaminophen) poisoning
Paraquat poisoning
Phenol (carbolic acid) poisoning
POCSO Act (child sexual abuse)
Poisoning antidotes (general)
Professional misconduct
Putrefaction (postmortem)
Res ipsa loquitur
Rigor mortis and cadaveric spasm
Salicylate poisoning
Scorpion sting
Snakebite envenoming
Strychnine poisoning
Sulfonylurea toxicity
Tetrodotoxin (TTX)
Thallium poisoning
Time since death (PMI)
Toxic alcohols (methanol, EG)
Toxicology sample preservation
Tricyclic antidepressant (TCA) overdose
Yellow oleander poisoning

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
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
1. Create one downloadable file named B059-FMT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B059-FMT-R-part2.jsonl (then part3 and so on).
```

## B060-FMT-R

Forensic Medicine, new concepts.
Jobs: FMT-R013. About 42 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B060-FMT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B060-FMT-R
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-R013: TOPIC "General toxicology", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
Abrin (Abrus precatorius) poisoning
Activated charcoal
Adipocere (saponification)
Age of consent for treatment
Aluminium phosphide poisoning
Amanita (alpha-amanitin) poisoning
Anticholinergic poisoning (datura)
Arsenic poisoning
Benzodiazepine overdose (flumazenil)
Beta-blocker poisoning
Brainstem death (THOA)
Burns: antemortem vs postmortem
Calcium channel blocker overdose
Carbon monoxide poisoning (CO)
Carbon tetrachloride toxicity
Cocaine toxicity
Contusion (bruise) dating
Corrosive acid poisoning
Cyanide poisoning
Dactylography (fingerprints)
Dental age estimation (Gustafson)
Dialysable toxins (I STUMBLE)
Digoxin toxicity
Dimercaprol (BAL)
Dinitrophenol poisoning
Drowning (antemortem)
Dying declaration
Epidemic dropsy (argemone oil)
Fetal age estimation (Haase)
Firearm wounds: range of fire
Fluoroacetate poisoning
Hanging and ligature strangulation
Head injury: skull and brain
Hydrostatic test (lungs)
Inquest (Indian criminal procedure)
Iron poisoning
Isoniazid toxicity
Jamaican vomiting sickness
Lacerated wounds
Lathyrism (kesari dal)
Lead poisoning (plumbism)
Lightning injury
Livor mortis (postmortem lividity)
McNaughton rule (insanity)
Medical confidentiality
Medical termination of pregnancy (MTP)
Mental Healthcare Act 2017
Mercury poisoning
Opioid overdose and naloxone
Organophosphate poisoning
Paracetamol (acetaminophen) poisoning
Paraquat poisoning
Phenol (carbolic acid) poisoning
POCSO Act (child sexual abuse)
Poisoning antidotes (general)
Professional misconduct
Putrefaction (postmortem)
Res ipsa loquitur
Rigor mortis and cadaveric spasm
Salicylate poisoning
Scorpion sting
Snakebite envenoming
Strychnine poisoning
Sulfonylurea toxicity
Tetrodotoxin (TTX)
Thallium poisoning
Time since death (PMI)
Toxic alcohols (methanol, EG)
Toxicology sample preservation
Tricyclic antidepressant (TCA) overdose
Yellow oleander poisoning

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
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
1. Create one downloadable file named B060-FMT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B060-FMT-R-part2.jsonl (then part3 and so on).
```

## B061-FMT-D

Forensic Medicine, go deeper.
Jobs: FMT-D014, FMT-D015, FMT-D016, FMT-D017. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B061-FMT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B061-FMT-D
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE FMT-D014: 10 concepts
     - Adipocere (saponification)
     - Mental Healthcare Act 2017
     - Professional misconduct
     - Abrin (Abrus precatorius) poisoning
     - Age of consent for treatment
     - Brainstem death (THOA)
     - Burns: antemortem vs postmortem
     - Calcium channel blocker overdose
     - Carbon tetrachloride toxicity
     - Contusion (bruise) dating
  - FILE FMT-D015: 10 concepts
     - Corrosive acid poisoning
     - Dactylography (fingerprints)
     - Dental age estimation (Gustafson)
     - Dialysable toxins (I STUMBLE)
     - Dimercaprol (BAL)
     - Dinitrophenol poisoning
     - Drowning (antemortem)
     - Dying declaration
     - Epidemic dropsy (argemone oil)
     - Fetal age estimation (Haase)
  - FILE FMT-D016: 10 concepts
     - Firearm wounds: range of fire
     - Fluoroacetate poisoning
     - Hydrostatic test (lungs)
     - Inquest (Indian criminal procedure)
     - Isoniazid toxicity
     - Jamaican vomiting sickness
     - Lacerated wounds
     - Lathyrism (kesari dal)
     - Lightning injury
     - Livor mortis (postmortem lividity)
  - FILE FMT-D017: 10 concepts
     - McNaughton rule (insanity)
     - Medical confidentiality
     - Medical termination of pregnancy (MTP)
     - Mercury poisoning
     - Paraquat poisoning
     - Phenol (carbolic acid) poisoning
     - POCSO Act (child sexual abuse)
     - Poisoning antidotes (general)
     - Rigor mortis and cadaveric spasm
     - Scorpion sting

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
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
1. Create one downloadable file named B061-FMT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B061-FMT-D-part2.jsonl (then part3 and so on).
```

## B062-FMT-D

Forensic Medicine, go deeper.
Jobs: FMT-D018, FMT-D019, FMT-D020, FMT-D021. About 87 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B062-FMT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B062-FMT-D
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE FMT-D018: 10 concepts
     - Sulfonylurea toxicity
     - Tetrodotoxin (TTX)
     - Thallium poisoning
     - Time since death (PMI)
     - Toxicology sample preservation
     - Tricyclic antidepressant (TCA) overdose
     - Yellow oleander poisoning
     - Activated charcoal
     - Aluminium phosphide poisoning
     - Amanita (alpha-amanitin) poisoning
  - FILE FMT-D019: 10 concepts
     - Arsenic poisoning
     - Digoxin toxicity
     - Hanging and ligature strangulation
     - Head injury: skull and brain
     - Iron poisoning
     - Opioid overdose and naloxone
     - Putrefaction (postmortem)
     - Res ipsa loquitur
     - Snakebite envenoming
     - Strychnine poisoning
  - FILE FMT-D020: 10 concepts
     - Anticholinergic poisoning (datura)
     - Benzodiazepine overdose (flumazenil)
     - Beta-blocker poisoning
     - Cocaine toxicity
     - Salicylate poisoning
     - Toxic alcohols (methanol, EG)
     - Cyanide poisoning
     - Carbon monoxide poisoning (CO)
     - Lead poisoning (plumbism)
     - Paracetamol (acetaminophen) poisoning
  - FILE FMT-D021: 1 concepts
     - Organophosphate poisoning

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Forensic Medicine",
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
1. Create one downloadable file named B062-FMT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B062-FMT-D-part2.jsonl (then part3 and so on).
```

## B063-FMT-I

Forensic Medicine, images.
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

## B064-FMT-I

Forensic Medicine, images.
Jobs: FMT-I026, FMT-I027, FMT-I028, FMT-I029. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B064-FMT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B064-FMT-I
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-I026: TOPIC "Autopsy", COUNT 10
  - FILE FMT-I027: TOPIC "Mechanical injuries", COUNT 10
  - FILE FMT-I028: TOPIC "Firearm injuries", COUNT 10
  - FILE FMT-I029: TOPIC "Regional injuries", COUNT 10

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
1. Create one downloadable file named B064-FMT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B064-FMT-I-part2.jsonl (then part3 and so on).
```

## B065-FMT-I

Forensic Medicine, images.
Jobs: FMT-I030, FMT-I031, FMT-I032. About 21 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B065-FMT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B065-FMT-I
SUBJECT: Forensic Medicine
JOBS (do all of them, in this order):
  - FILE FMT-I030: TOPIC "Thermal and electrical injuries", COUNT 10
  - FILE FMT-I031: TOPIC "Asphyxial deaths", COUNT 10
  - FILE FMT-I032: TOPIC "Sexual offences and POCSO", COUNT 10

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
1. Create one downloadable file named B065-FMT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B065-FMT-I-part2.jsonl (then part3 and so on).
```

## B066-ORT-R

Orthopaedics, new concepts.
Jobs: ORT-R001, ORT-R002, ORT-R003, ORT-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B066-ORT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B066-ORT-R
SUBJECT: Orthopaedics
JOBS (do all of them, in this order):
  - FILE ORT-R001: TOPIC "Fracture basics and healing", COUNT 15
  - FILE ORT-R002: TOPIC "Upper limb fractures", COUNT 15
  - FILE ORT-R003: TOPIC "Lower limb fractures", COUNT 15
  - FILE ORT-R004: TOPIC "Spinal injuries", COUNT 15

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
1. Create one downloadable file named B066-ORT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B066-ORT-R-part2.jsonl (then part3 and so on).
```

## B067-ORT-R

Orthopaedics, new concepts.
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

## B068-ORT-D

Orthopaedics, go deeper.
Jobs: ORT-D009, ORT-D010, ORT-D011, ORT-D012. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B068-ORT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B068-ORT-D
SUBJECT: Orthopaedics
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ORT-D009: 10 concepts
     - Bone tumour epicentres
     - Osteopetrosis
     - Piriformis syndrome
     - Posterior hip dislocation
     - Total hip arthroplasty dislocation
     - Adhesive capsulitis (frozen shoulder)
     - Adolescent idiopathic scoliosis (AIS)
     - Adult flatfoot (PTT dysfunction)
     - Anterior cruciate ligament (ACL)
     - Atypical femoral fracture
  - FILE ORT-D010: 10 concepts
     - Bennett fracture
     - Blount disease (tibia vara)
     - Bucket-handle meniscal tear
     - Calcaneus fracture
     - Carpal tunnel syndrome
     - Cervical spondylotic myelopathy
     - Charcot neuroarthropathy
     - Chondroblastoma
     - Chondrosarcoma
     - Chordoma
  - FILE ORT-D011: 10 concepts
     - Chronic osteomyelitis (Brodie abscess)
     - Clubfoot (CTEV)
     - Common peroneal nerve palsy
     - Complex regional pain syndrome (CRPS)
     - Congenital muscular torticollis
     - Femoral shaft fracture
     - Fracture healing (primary vs secondary)
     - Hallux valgus
     - Hook of hamate fracture
     - Housemaid's knee (prepatellar)
  - FILE ORT-D012: 10 concepts
     - Impending pathologic fracture
     - Intertrochanteric fracture
     - Klippel-Feil syndrome
     - Knee dislocation
     - Lateral epicondylitis
     - Lateral humeral condyle fracture
     - Legg-Calve-Perthes disease
     - Lisfranc injury
     - Lumbar spinal stenosis
     - Lunate dislocation

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Orthopaedics",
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
1. Create one downloadable file named B068-ORT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B068-ORT-D-part2.jsonl (then part3 and so on).
```

## B069-ORT-D

Orthopaedics, go deeper.
Jobs: ORT-D013, ORT-D014, ORT-D015, ORT-D016. About 106 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B069-ORT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B069-ORT-D
SUBJECT: Orthopaedics
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ORT-D013: 10 concepts
     - Madelung deformity
     - Melorheostosis
     - Myositis ossificans
     - Non-ossifying fibroma
     - Olecranon bursitis
     - Ollier and Maffucci syndromes
     - Osgood-Schlatter disease
     - Osteochondritis dissecans
     - Osteochondroma
     - Osteoid osteoma
  - FILE ORT-D014: 10 concepts
     - Patella fracture
     - Patellar dislocation (lateral)
     - Pelvic ring fracture (Young-Burgess)
     - Pigmented villonodular synovitis (PVNS)
     - Plantar fasciitis
     - Posterior shoulder dislocation
     - Pyogenic flexor tenosynovitis
     - Radial head fracture
     - Salter-Harris fractures
     - Skier's thumb (UCL injury)
  - FILE ORT-D015: 10 concepts
     - Spinal cord injury syndromes
     - Spondylolysis and spondylolisthesis
     - Talus neck fracture
     - Tarsal tunnel syndrome
     - Thoracolumbar fracture (Denis)
     - Tibial plateau fracture
     - Toddler's fracture
     - Trendelenburg gait
     - Trigger finger
     - Unhappy triad (O'Donoghue)
  - FILE ORT-D016: 8 concepts
     - Achilles tendon rupture
     - Achondroplasia
     - Ankle fracture (Weber, Maisonneuve)
     - Avascular necrosis of femoral head
     - Baker cyst (popliteal cyst)
     - Biceps tendon rupture
     - Brachial plexus: Erb's palsy
     - Cauda equina syndrome

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Orthopaedics",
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
1. Create one downloadable file named B069-ORT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B069-ORT-D-part2.jsonl (then part3 and so on).
```

## B070-ORT-I

Orthopaedics, images.
Jobs: ORT-I017, ORT-I018, ORT-I019, ORT-I020. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B070-ORT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B070-ORT-I
SUBJECT: Orthopaedics
JOBS (do all of them, in this order):
  - FILE ORT-I017: TOPIC "Fracture basics and healing", COUNT 10
  - FILE ORT-I018: TOPIC "Upper limb fractures", COUNT 10
  - FILE ORT-I019: TOPIC "Lower limb fractures", COUNT 10
  - FILE ORT-I020: TOPIC "Spinal injuries", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Orthopaedics",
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
1. Create one downloadable file named B070-ORT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B070-ORT-I-part2.jsonl (then part3 and so on).
```

## B071-ORT-I

Orthopaedics, images.
Jobs: ORT-I021, ORT-I022, ORT-I023, ORT-I024. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B071-ORT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B071-ORT-I
SUBJECT: Orthopaedics
JOBS (do all of them, in this order):
  - FILE ORT-I021: TOPIC "Dislocations", COUNT 10
  - FILE ORT-I022: TOPIC "Peripheral nerve injuries", COUNT 10
  - FILE ORT-I023: TOPIC "Bone and joint infections, including spinal TB", COUNT 10
  - FILE ORT-I024: TOPIC "Bone tumours", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Orthopaedics",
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
1. Create one downloadable file named B071-ORT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B071-ORT-I-part2.jsonl (then part3 and so on).
```

## B072-ORT-I

Orthopaedics, images.
Jobs: ORT-I025, ORT-I026, ORT-I027. About 21 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B072-ORT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B072-ORT-I
SUBJECT: Orthopaedics
JOBS (do all of them, in this order):
  - FILE ORT-I025: TOPIC "Metabolic bone disease", COUNT 10
  - FILE ORT-I026: TOPIC "Paediatric orthopaedics: CTEV, DDH, Perthes, SCFE", COUNT 10
  - FILE ORT-I027: TOPIC "Arthritis", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Orthopaedics",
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
1. Create one downloadable file named B072-ORT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B072-ORT-I-part2.jsonl (then part3 and so on).
```

## B073-PED-R

Pediatrics, new concepts.
Jobs: PED-R001, PED-R002, PED-R003, PED-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B073-PED-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B073-PED-R
SUBJECT: Pediatrics
JOBS (do all of them, in this order):
  - FILE PED-R001: TOPIC "Growth and anthropometry", COUNT 15
  - FILE PED-R002: TOPIC "Developmental milestones", COUNT 15
  - FILE PED-R003: TOPIC "Nutrition and severe acute malnutrition", COUNT 15
  - FILE PED-R004: TOPIC "Neonatology", COUNT 15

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
1. Create one downloadable file named B073-PED-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B073-PED-R-part2.jsonl (then part3 and so on).
```

## B074-PED-R

Pediatrics, new concepts.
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

## B075-PED-R

Pediatrics, new concepts.
Jobs: PED-R009, PED-R010, PED-R011, PED-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B075-PED-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B075-PED-R
SUBJECT: Pediatrics
JOBS (do all of them, in this order):
  - FILE PED-R009: TOPIC "Congenital heart disease", COUNT 15
  - FILE PED-R010: TOPIC "Paediatric GI and liver", COUNT 15
  - FILE PED-R011: TOPIC "Paediatric nephrology", COUNT 15
  - FILE PED-R012: TOPIC "Paediatric neurology", COUNT 15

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
1. Create one downloadable file named B075-PED-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B075-PED-R-part2.jsonl (then part3 and so on).
```

## B076-PED-R

Pediatrics, new concepts.
Jobs: PED-R013, PED-R014, PED-R015, PED-R016. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B076-PED-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B076-PED-R
SUBJECT: Pediatrics
JOBS (do all of them, in this order):
  - FILE PED-R013: TOPIC "Paediatric haematology and oncology", COUNT 15
  - FILE PED-R014: TOPIC "Paediatric endocrinology", COUNT 15
  - FILE PED-R015: TOPIC "Inborn errors of metabolism", COUNT 15
  - FILE PED-R016: TOPIC "IMNCI and adolescent health", COUNT 15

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
1. Create one downloadable file named B076-PED-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B076-PED-R-part2.jsonl (then part3 and so on).
```

## B077-PED-D

Pediatrics, go deeper.
Jobs: PED-D017, PED-D018, PED-D019, PED-D020. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B077-PED-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B077-PED-D
SUBJECT: Pediatrics
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PED-D017: 10 concepts
     - Atrial septal defect (ASD)
     - Button battery ingestion
     - Corrected age (preterm infant)
     - Edwards syndrome (trisomy 18)
     - Maintenance IV fluids (Holliday-Segar)
     - Vitamin K deficiency bleeding
     - Apgar score
     - ARPKD (autosomal recessive PKD)
     - Bartter syndrome
     - Benign rolandic epilepsy (BRE)
  - FILE PED-D018: 10 concepts
     - Breastfeeding contraindications
     - Breath-holding spells
     - Bronchopulmonary dysplasia (BPD)
     - Congenital heart disease: CXR signs
     - Cow's milk in infancy
     - Croup (laryngotracheobronchitis)
     - Dandy-Walker malformation
     - Distal renal tubular acidosis (RTA)
     - Ebstein anomaly
     - Erythema infectiosum (fifth disease)
  - FILE PED-D019: 10 concepts
     - Foreign body aspiration
     - Haemolytic disease of newborn
     - Hand, foot and mouth disease
     - Heart failure in infants
     - Henoch-Schonlein purpura (HSP)
     - Hyperoxia test (cyanotic newborn)
     - Hypoplastic left heart syndrome (HLHS)
     - Innocent (Still) murmur
     - Intraventricular haemorrhage (IVH)
     - Meconium aspiration syndrome (MAS)
  - FILE PED-D020: 10 concepts
     - MIS-C (multisystem inflammatory)
     - Mumps
     - Neonatal abstinence syndrome (NAS)
     - Neonatal hypoglycaemia
     - Neonatal polycythaemia
     - Neonatal seizures
     - Neurofibromatosis type 1 (NF1)
     - New Ballard score (gestational age)
     - Nocturnal enuresis
     - Non-accidental trauma (child abuse)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Pediatrics",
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
1. Create one downloadable file named B077-PED-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B077-PED-D-part2.jsonl (then part3 and so on).
```

## B078-PED-D

Pediatrics, go deeper.
Jobs: PED-D021, PED-D022, PED-D023, PED-D024. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B078-PED-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B078-PED-D
SUBJECT: Pediatrics
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PED-D021: 10 concepts
     - Oesophageal atresia with TEF
     - Paediatric headache (red flags)
     - Paediatric hypertension (AAP)
     - Persistent diarrhoea
     - Persistent truncus arteriosus
     - Post-streptococcal GN (PSGN)
     - Precocious puberty
     - Primary teeth eruption
     - Pulmonary sequestration
     - Scarlet fever
  - FILE PED-D022: 10 concepts
     - Silverman-Anderson score
     - Staphylococcal pneumonia
     - Supraventricular tachycardia (SVT)
     - Total anomalous pulmonary return (TAPVR)
     - Transient tachypnoea of newborn (TTN)
     - Tricuspid atresia
     - Turner syndrome (45,X)
     - Umbilical granuloma
     - Umbilical hernia
     - Ventricular septal defect (VSD)
  - FILE PED-D023: 10 concepts
     - Vesicoureteric reflux (VUR)
     - Vitamin A deficiency (xerophthalmia)
     - Williams syndrome
     - X-linked hypophosphatemic rickets (XLH)
     - Apnoea of prematurity (AOP)
     - Birth injuries of the scalp
     - Cerebral palsy
     - Congenital hypothyroidism
     - Congenital syphilis
     - Constitutional growth delay
  - FILE PED-D024: 10 concepts
     - Duodenal atresia
     - Failure to thrive (FTT)
     - Gastroschisis
     - Long QT syndrome
     - Neonatal hypothermia (KMC)
     - Noonan syndrome
     - Patau syndrome (trisomy 13)
     - Pertussis (whooping cough)
     - Pneumonia in children (IMNCI)
     - Posterior urethral valves (PUV)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Pediatrics",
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
1. Create one downloadable file named B078-PED-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B078-PED-D-part2.jsonl (then part3 and so on).
```

## B079-PED-D

Pediatrics, go deeper.
Jobs: PED-D025, PED-D026, PED-D027, PED-D028. About 104 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B079-PED-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B079-PED-D
SUBJECT: Pediatrics
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PED-D025: 10 concepts
     - Primitive reflexes
     - Respiratory distress syndrome (RDS)
     - Roseola infantum (HHV-6)
     - Spinal muscular atrophy (SMA)
     - Subacute sclerosing panencephalitis
     - Acute watery diarrhoea (AWD)
     - Asthma in children
     - Bronchiolitis (RSV)
     - Childhood absence epilepsy
     - Congenital TORCH infections
  - FILE PED-D026: 10 concepts
     - Diphtheria
     - Febrile seizures
     - Growth milestones (infant)
     - Hirschsprung disease
     - Hypoxic-ischaemic encephalopathy (HIE)
     - Neonatal jaundice
     - Patent ductus arteriosus (PDA)
     - Puberty onset (Tanner staging)
     - Pyloric stenosis
     - Reye syndrome
  - FILE PED-D027: 10 concepts
     - Scurvy (vitamin C deficiency)
     - Transposition of great arteries (TGA)
     - Varicella (chickenpox)
     - Wilms tumour (nephroblastoma)
     - Acute rheumatic fever (ARF)
     - Congenital diaphragmatic hernia
     - DiGeorge syndrome (22q11.2)
     - Neonatal sepsis and meningitis
     - Nephrotic syndrome in children
     - Nutritional rickets (vitamin D)
  - FILE PED-D028: 7 concepts
     - Necrotising enterocolitis (NEC)
     - Neonatal resuscitation (NRP)
     - West syndrome (infantile spasms)
     - Kawasaki disease
     - Tetralogy of Fallot
     - Developmental milestones
     - Severe acute malnutrition (SAM)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Pediatrics",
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
1. Create one downloadable file named B079-PED-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B079-PED-D-part2.jsonl (then part3 and so on).
```

## B080-PED-I

Pediatrics, images.
Jobs: PED-I029, PED-I030, PED-I031, PED-I032. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B080-PED-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B080-PED-I
SUBJECT: Pediatrics
JOBS (do all of them, in this order):
  - FILE PED-I029: TOPIC "Growth and anthropometry", COUNT 10
  - FILE PED-I030: TOPIC "Developmental milestones", COUNT 10
  - FILE PED-I031: TOPIC "Nutrition and severe acute malnutrition", COUNT 10
  - FILE PED-I032: TOPIC "Neonatology", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Pediatrics",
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
1. Create one downloadable file named B080-PED-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B080-PED-I-part2.jsonl (then part3 and so on).
```

## B081-BIO-R

Biochemistry, new concepts.
Jobs: BIO-R001, BIO-R002, BIO-R003, BIO-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B081-BIO-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B081-BIO-R
SUBJECT: Biochemistry
JOBS (do all of them, in this order):
  - FILE BIO-R001: TOPIC "Carbohydrate metabolism", part 1 of 2, COUNT 15
  - FILE BIO-R002: TOPIC "Carbohydrate metabolism", part 2 of 2, COUNT 15
  - FILE BIO-R003: TOPIC "Lipid metabolism", COUNT 15
  - FILE BIO-R004: TOPIC "Amino acid metabolism and disorders", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
2,3-BPG and RBC glycolysis
Abetalipoproteinaemia
Acetyl-CoA carboxylase (ACC)
Acute intermittent porphyria
Adenosine deaminase (ADA) deficiency
Alcohol-induced hypoglycaemia
Alkaptonuria
Amino acid derivatives
Amino acid properties
Ataxia-telangiectasia
Bacterial conjugation
Bacterial transduction
Bacterial transformation
Base excision repair (BER)
Beta-oxidation and MCAD deficiency
Bile acid synthesis
Bilirubin metabolism
Biotin (vitamin B7)
Birt-Hogg-Dubé syndrome
Blotting techniques
Cardiolipin
Carnitine shuttle and CPT deficiency
Charcot-Marie-Tooth disease (CMT)
Chargaff rules
Cholesterol biosynthesis
Collagen and elastin synthesis
Cori disease (GSD III)
CRISPR-Cas9
Cystic fibrosis (CFTR)
Cystinosis
Cystinuria
De novo purine synthesis
DNA replication enzymes
Duchenne muscular dystrophy
Ehlers-Danlos syndrome
Electron transport chain
Enzyme kinetics (Km, Vmax, inhibition)
Epigenetics and chromatin
Essential fatty acids
Fabry disease
Farber disease
Fetal hemoglobin (HbF)
Folate deficiency
Fragile X syndrome
G6PD deficiency and HMP shunt
Galactosaemia (classic, GALT)
Gaucher disease
Glucokinase and hexokinase
Gluconeogenesis
GLUT transporters
Glycogen synthesis and breakdown
Glycolysis regulation (PFK-1)
Gunther disease (CEP)
Hardy-Weinberg equilibrium
Hartnup disease
HDL metabolism (Tangier, LCAT)
Heme biosynthesis
Hepcidin and iron regulation
Hereditary fructose intolerance (HFI)
Homocystinuria
Hormone-sensitive lipase
Huntington disease
Hyperlipoproteinaemia (types I, III)
I-cell disease (mucolipidosis II)
Isovaleric acidemia
Ketone bodies
Krabbe disease
Lac operon
Lesch-Nyhan syndrome
Lipoproteins and apolipoproteins
Lynch syndrome (HNPCC)
Maple syrup urine disease (MSUD)
Marfan syndrome (fibrillin-1)
McArdle disease (GSD V)
Menkes disease (ATP7A)
Metachromatic leukodystrophy
Methionine cycle and homocysteine
Methylmalonic acidemia
MicroRNA (miRNA)
Mitochondrial inheritance and MERRF
Molecular diagnostics (PCR, RFLP)
Molybdenum cofactor deficiency
Mucopolysaccharidoses (MPS)
Neurofibromatosis type 2 (NF2)
Niacin (vitamin B3) deficiency
Niemann-Pick disease
Oculocutaneous albinism
Osteogenesis imperfecta (OI)
p53 and Li-Fraumeni syndrome
Pantothenic acid (vitamin B5)
PCR (polymerase chain reaction)
Phenylketonuria (PKU)
Pleiotropy
Polyol pathway (sorbitol)
Pompe disease (GSD II)
Porphyria cutanea tarda
Prader-Willi syndrome
Pyrimidine synthesis and catabolism
Pyruvate carboxylase and anaplerosis
Pyruvate dehydrogenase complex (PDC)
Real-time PCR (Ct value)
Refsum disease
Retinoblastoma (RB) protein
Selenium (trace element)
Short-chain fatty acids
Sirtuins (SIRT1)
Sitosterolaemia
Steroidogenesis and CAH
Tay-Sachs disease (GM2)
TCA cycle
Telomerase
Thiamine and Wernicke encephalopathy
Transamination and deamination
Transcription and splicing
Translation (protein synthesis)
Transposons
Ubiquitin-proteasome system
Urea cycle and hyperammonemia
Uric acid metabolism
Vitamin A and xerophthalmia
Vitamin B12 (cobalamin) deficiency
Vitamin B2 (riboflavin)
Vitamin B6 (PLP)
Vitamin C (ascorbic acid) and scurvy
Vitamin D activation (calcitriol)
Vitamin E (tocopherol)
Vitamin K
Von Gierke disease (GSD I)
Warburg effect (aerobic glycolysis)
Wolman disease (LAL deficiency)
X-chromosome inactivation (Barr body)
X-linked adrenoleukodystrophy
X-linked inheritance
Xeroderma pigmentosum
Zellweger syndrome (peroxisomal)
Zinc deficiency (acrodermatitis)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B081-BIO-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B081-BIO-R-part2.jsonl (then part3 and so on).
```

## B082-BIO-R

Biochemistry, new concepts.
Jobs: BIO-R005, BIO-R006, BIO-R007, BIO-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B082-BIO-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B082-BIO-R
SUBJECT: Biochemistry
JOBS (do all of them, in this order):
  - FILE BIO-R005: TOPIC "Proteins and enzymes", COUNT 15
  - FILE BIO-R006: TOPIC "Fat-soluble vitamins", COUNT 15
  - FILE BIO-R007: TOPIC "Water-soluble vitamins", COUNT 15
  - FILE BIO-R008: TOPIC "Minerals and trace elements", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
2,3-BPG and RBC glycolysis
Abetalipoproteinaemia
Acetyl-CoA carboxylase (ACC)
Acute intermittent porphyria
Adenosine deaminase (ADA) deficiency
Alcohol-induced hypoglycaemia
Alkaptonuria
Amino acid derivatives
Amino acid properties
Ataxia-telangiectasia
Bacterial conjugation
Bacterial transduction
Bacterial transformation
Base excision repair (BER)
Beta-oxidation and MCAD deficiency
Bile acid synthesis
Bilirubin metabolism
Biotin (vitamin B7)
Birt-Hogg-Dubé syndrome
Blotting techniques
Cardiolipin
Carnitine shuttle and CPT deficiency
Charcot-Marie-Tooth disease (CMT)
Chargaff rules
Cholesterol biosynthesis
Collagen and elastin synthesis
Cori disease (GSD III)
CRISPR-Cas9
Cystic fibrosis (CFTR)
Cystinosis
Cystinuria
De novo purine synthesis
DNA replication enzymes
Duchenne muscular dystrophy
Ehlers-Danlos syndrome
Electron transport chain
Enzyme kinetics (Km, Vmax, inhibition)
Epigenetics and chromatin
Essential fatty acids
Fabry disease
Farber disease
Fetal hemoglobin (HbF)
Folate deficiency
Fragile X syndrome
G6PD deficiency and HMP shunt
Galactosaemia (classic, GALT)
Gaucher disease
Glucokinase and hexokinase
Gluconeogenesis
GLUT transporters
Glycogen synthesis and breakdown
Glycolysis regulation (PFK-1)
Gunther disease (CEP)
Hardy-Weinberg equilibrium
Hartnup disease
HDL metabolism (Tangier, LCAT)
Heme biosynthesis
Hepcidin and iron regulation
Hereditary fructose intolerance (HFI)
Homocystinuria
Hormone-sensitive lipase
Huntington disease
Hyperlipoproteinaemia (types I, III)
I-cell disease (mucolipidosis II)
Isovaleric acidemia
Ketone bodies
Krabbe disease
Lac operon
Lesch-Nyhan syndrome
Lipoproteins and apolipoproteins
Lynch syndrome (HNPCC)
Maple syrup urine disease (MSUD)
Marfan syndrome (fibrillin-1)
McArdle disease (GSD V)
Menkes disease (ATP7A)
Metachromatic leukodystrophy
Methionine cycle and homocysteine
Methylmalonic acidemia
MicroRNA (miRNA)
Mitochondrial inheritance and MERRF
Molecular diagnostics (PCR, RFLP)
Molybdenum cofactor deficiency
Mucopolysaccharidoses (MPS)
Neurofibromatosis type 2 (NF2)
Niacin (vitamin B3) deficiency
Niemann-Pick disease
Oculocutaneous albinism
Osteogenesis imperfecta (OI)
p53 and Li-Fraumeni syndrome
Pantothenic acid (vitamin B5)
PCR (polymerase chain reaction)
Phenylketonuria (PKU)
Pleiotropy
Polyol pathway (sorbitol)
Pompe disease (GSD II)
Porphyria cutanea tarda
Prader-Willi syndrome
Pyrimidine synthesis and catabolism
Pyruvate carboxylase and anaplerosis
Pyruvate dehydrogenase complex (PDC)
Real-time PCR (Ct value)
Refsum disease
Retinoblastoma (RB) protein
Selenium (trace element)
Short-chain fatty acids
Sirtuins (SIRT1)
Sitosterolaemia
Steroidogenesis and CAH
Tay-Sachs disease (GM2)
TCA cycle
Telomerase
Thiamine and Wernicke encephalopathy
Transamination and deamination
Transcription and splicing
Translation (protein synthesis)
Transposons
Ubiquitin-proteasome system
Urea cycle and hyperammonemia
Uric acid metabolism
Vitamin A and xerophthalmia
Vitamin B12 (cobalamin) deficiency
Vitamin B2 (riboflavin)
Vitamin B6 (PLP)
Vitamin C (ascorbic acid) and scurvy
Vitamin D activation (calcitriol)
Vitamin E (tocopherol)
Vitamin K
Von Gierke disease (GSD I)
Warburg effect (aerobic glycolysis)
Wolman disease (LAL deficiency)
X-chromosome inactivation (Barr body)
X-linked adrenoleukodystrophy
X-linked inheritance
Xeroderma pigmentosum
Zellweger syndrome (peroxisomal)
Zinc deficiency (acrodermatitis)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B082-BIO-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B082-BIO-R-part2.jsonl (then part3 and so on).
```

## B083-BIO-R

Biochemistry, new concepts.
Jobs: BIO-R009, BIO-R010, BIO-R011, BIO-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B083-BIO-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B083-BIO-R
SUBJECT: Biochemistry
JOBS (do all of them, in this order):
  - FILE BIO-R009: TOPIC "Nucleotide metabolism", COUNT 15
  - FILE BIO-R010: TOPIC "DNA replication, transcription and translation", COUNT 15
  - FILE BIO-R011: TOPIC "Molecular techniques: PCR, blotting, sequencing", COUNT 15
  - FILE BIO-R012: TOPIC "Heme and bilirubin metabolism", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
2,3-BPG and RBC glycolysis
Abetalipoproteinaemia
Acetyl-CoA carboxylase (ACC)
Acute intermittent porphyria
Adenosine deaminase (ADA) deficiency
Alcohol-induced hypoglycaemia
Alkaptonuria
Amino acid derivatives
Amino acid properties
Ataxia-telangiectasia
Bacterial conjugation
Bacterial transduction
Bacterial transformation
Base excision repair (BER)
Beta-oxidation and MCAD deficiency
Bile acid synthesis
Bilirubin metabolism
Biotin (vitamin B7)
Birt-Hogg-Dubé syndrome
Blotting techniques
Cardiolipin
Carnitine shuttle and CPT deficiency
Charcot-Marie-Tooth disease (CMT)
Chargaff rules
Cholesterol biosynthesis
Collagen and elastin synthesis
Cori disease (GSD III)
CRISPR-Cas9
Cystic fibrosis (CFTR)
Cystinosis
Cystinuria
De novo purine synthesis
DNA replication enzymes
Duchenne muscular dystrophy
Ehlers-Danlos syndrome
Electron transport chain
Enzyme kinetics (Km, Vmax, inhibition)
Epigenetics and chromatin
Essential fatty acids
Fabry disease
Farber disease
Fetal hemoglobin (HbF)
Folate deficiency
Fragile X syndrome
G6PD deficiency and HMP shunt
Galactosaemia (classic, GALT)
Gaucher disease
Glucokinase and hexokinase
Gluconeogenesis
GLUT transporters
Glycogen synthesis and breakdown
Glycolysis regulation (PFK-1)
Gunther disease (CEP)
Hardy-Weinberg equilibrium
Hartnup disease
HDL metabolism (Tangier, LCAT)
Heme biosynthesis
Hepcidin and iron regulation
Hereditary fructose intolerance (HFI)
Homocystinuria
Hormone-sensitive lipase
Huntington disease
Hyperlipoproteinaemia (types I, III)
I-cell disease (mucolipidosis II)
Isovaleric acidemia
Ketone bodies
Krabbe disease
Lac operon
Lesch-Nyhan syndrome
Lipoproteins and apolipoproteins
Lynch syndrome (HNPCC)
Maple syrup urine disease (MSUD)
Marfan syndrome (fibrillin-1)
McArdle disease (GSD V)
Menkes disease (ATP7A)
Metachromatic leukodystrophy
Methionine cycle and homocysteine
Methylmalonic acidemia
MicroRNA (miRNA)
Mitochondrial inheritance and MERRF
Molecular diagnostics (PCR, RFLP)
Molybdenum cofactor deficiency
Mucopolysaccharidoses (MPS)
Neurofibromatosis type 2 (NF2)
Niacin (vitamin B3) deficiency
Niemann-Pick disease
Oculocutaneous albinism
Osteogenesis imperfecta (OI)
p53 and Li-Fraumeni syndrome
Pantothenic acid (vitamin B5)
PCR (polymerase chain reaction)
Phenylketonuria (PKU)
Pleiotropy
Polyol pathway (sorbitol)
Pompe disease (GSD II)
Porphyria cutanea tarda
Prader-Willi syndrome
Pyrimidine synthesis and catabolism
Pyruvate carboxylase and anaplerosis
Pyruvate dehydrogenase complex (PDC)
Real-time PCR (Ct value)
Refsum disease
Retinoblastoma (RB) protein
Selenium (trace element)
Short-chain fatty acids
Sirtuins (SIRT1)
Sitosterolaemia
Steroidogenesis and CAH
Tay-Sachs disease (GM2)
TCA cycle
Telomerase
Thiamine and Wernicke encephalopathy
Transamination and deamination
Transcription and splicing
Translation (protein synthesis)
Transposons
Ubiquitin-proteasome system
Urea cycle and hyperammonemia
Uric acid metabolism
Vitamin A and xerophthalmia
Vitamin B12 (cobalamin) deficiency
Vitamin B2 (riboflavin)
Vitamin B6 (PLP)
Vitamin C (ascorbic acid) and scurvy
Vitamin D activation (calcitriol)
Vitamin E (tocopherol)
Vitamin K
Von Gierke disease (GSD I)
Warburg effect (aerobic glycolysis)
Wolman disease (LAL deficiency)
X-chromosome inactivation (Barr body)
X-linked adrenoleukodystrophy
X-linked inheritance
Xeroderma pigmentosum
Zellweger syndrome (peroxisomal)
Zinc deficiency (acrodermatitis)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B083-BIO-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B083-BIO-R-part2.jsonl (then part3 and so on).
```

## B084-BIO-R

Biochemistry, new concepts.
Jobs: BIO-R013, BIO-R014, BIO-R015, BIO-R016. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B084-BIO-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B084-BIO-R
SUBJECT: Biochemistry
JOBS (do all of them, in this order):
  - FILE BIO-R013: TOPIC "Bioenergetics and oxidative phosphorylation", COUNT 15
  - FILE BIO-R014: TOPIC "Acid-base balance and electrolytes", COUNT 15
  - FILE BIO-R015: TOPIC "Organ function tests", COUNT 15
  - FILE BIO-R016: TOPIC "Hormones and signal transduction", COUNT 15

Jobs that share a topic are parts of one list: together they must cover the topic's most exam-relevant concepts without repeating any concept.

ALREADY IN OUR BANK (never return these as concepts, or close renamings of them):
2,3-BPG and RBC glycolysis
Abetalipoproteinaemia
Acetyl-CoA carboxylase (ACC)
Acute intermittent porphyria
Adenosine deaminase (ADA) deficiency
Alcohol-induced hypoglycaemia
Alkaptonuria
Amino acid derivatives
Amino acid properties
Ataxia-telangiectasia
Bacterial conjugation
Bacterial transduction
Bacterial transformation
Base excision repair (BER)
Beta-oxidation and MCAD deficiency
Bile acid synthesis
Bilirubin metabolism
Biotin (vitamin B7)
Birt-Hogg-Dubé syndrome
Blotting techniques
Cardiolipin
Carnitine shuttle and CPT deficiency
Charcot-Marie-Tooth disease (CMT)
Chargaff rules
Cholesterol biosynthesis
Collagen and elastin synthesis
Cori disease (GSD III)
CRISPR-Cas9
Cystic fibrosis (CFTR)
Cystinosis
Cystinuria
De novo purine synthesis
DNA replication enzymes
Duchenne muscular dystrophy
Ehlers-Danlos syndrome
Electron transport chain
Enzyme kinetics (Km, Vmax, inhibition)
Epigenetics and chromatin
Essential fatty acids
Fabry disease
Farber disease
Fetal hemoglobin (HbF)
Folate deficiency
Fragile X syndrome
G6PD deficiency and HMP shunt
Galactosaemia (classic, GALT)
Gaucher disease
Glucokinase and hexokinase
Gluconeogenesis
GLUT transporters
Glycogen synthesis and breakdown
Glycolysis regulation (PFK-1)
Gunther disease (CEP)
Hardy-Weinberg equilibrium
Hartnup disease
HDL metabolism (Tangier, LCAT)
Heme biosynthesis
Hepcidin and iron regulation
Hereditary fructose intolerance (HFI)
Homocystinuria
Hormone-sensitive lipase
Huntington disease
Hyperlipoproteinaemia (types I, III)
I-cell disease (mucolipidosis II)
Isovaleric acidemia
Ketone bodies
Krabbe disease
Lac operon
Lesch-Nyhan syndrome
Lipoproteins and apolipoproteins
Lynch syndrome (HNPCC)
Maple syrup urine disease (MSUD)
Marfan syndrome (fibrillin-1)
McArdle disease (GSD V)
Menkes disease (ATP7A)
Metachromatic leukodystrophy
Methionine cycle and homocysteine
Methylmalonic acidemia
MicroRNA (miRNA)
Mitochondrial inheritance and MERRF
Molecular diagnostics (PCR, RFLP)
Molybdenum cofactor deficiency
Mucopolysaccharidoses (MPS)
Neurofibromatosis type 2 (NF2)
Niacin (vitamin B3) deficiency
Niemann-Pick disease
Oculocutaneous albinism
Osteogenesis imperfecta (OI)
p53 and Li-Fraumeni syndrome
Pantothenic acid (vitamin B5)
PCR (polymerase chain reaction)
Phenylketonuria (PKU)
Pleiotropy
Polyol pathway (sorbitol)
Pompe disease (GSD II)
Porphyria cutanea tarda
Prader-Willi syndrome
Pyrimidine synthesis and catabolism
Pyruvate carboxylase and anaplerosis
Pyruvate dehydrogenase complex (PDC)
Real-time PCR (Ct value)
Refsum disease
Retinoblastoma (RB) protein
Selenium (trace element)
Short-chain fatty acids
Sirtuins (SIRT1)
Sitosterolaemia
Steroidogenesis and CAH
Tay-Sachs disease (GM2)
TCA cycle
Telomerase
Thiamine and Wernicke encephalopathy
Transamination and deamination
Transcription and splicing
Translation (protein synthesis)
Transposons
Ubiquitin-proteasome system
Urea cycle and hyperammonemia
Uric acid metabolism
Vitamin A and xerophthalmia
Vitamin B12 (cobalamin) deficiency
Vitamin B2 (riboflavin)
Vitamin B6 (PLP)
Vitamin C (ascorbic acid) and scurvy
Vitamin D activation (calcitriol)
Vitamin E (tocopherol)
Vitamin K
Von Gierke disease (GSD I)
Warburg effect (aerobic glycolysis)
Wolman disease (LAL deficiency)
X-chromosome inactivation (Barr body)
X-linked adrenoleukodystrophy
X-linked inheritance
Xeroderma pigmentosum
Zellweger syndrome (peroxisomal)
Zinc deficiency (acrodermatitis)

WHAT TO DO
For each job, choose COUNT concepts in its TOPIC that NEET-PG or INI-CET could test and that are not in ALREADY IN OUR BANK. Prefer concepts that appear in the current competency-based MBBS curriculum, national guidelines and standard textbooks' core chapters; prefer clinical decision points (diagnosis, first-line management, investigation of choice, drug of choice, classic signs, key numbers) over trivia. Research each concept and write one JSON line for it.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B084-BIO-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B084-BIO-R-part2.jsonl (then part3 and so on).
```

## B085-BIO-D

Biochemistry, go deeper.
Jobs: BIO-D017, BIO-D018, BIO-D019, BIO-D020. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B085-BIO-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B085-BIO-D
SUBJECT: Biochemistry
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE BIO-D017: 10 concepts
     - Chargaff rules
     - Real-time PCR (Ct value)
     - Vitamin B2 (riboflavin)
     - Ataxia-telangiectasia
     - Bacterial conjugation
     - Bacterial transduction
     - Bacterial transformation
     - Base excision repair (BER)
     - Biotin (vitamin B7)
     - Birt-Hogg-Dubé syndrome
  - FILE BIO-D018: 10 concepts
     - Cardiolipin
     - Charcot-Marie-Tooth disease (CMT)
     - Cori disease (GSD III)
     - Cystinosis
     - De novo purine synthesis
     - Essential fatty acids
     - Farber disease
     - Fetal hemoglobin (HbF)
     - Folate deficiency
     - Gaucher disease
  - FILE BIO-D019: 10 concepts
     - Glucokinase and hexokinase
     - Gunther disease (CEP)
     - Isovaleric acidemia
     - Krabbe disease
     - Lac operon
     - Marfan syndrome (fibrillin-1)
     - Metachromatic leukodystrophy
     - MicroRNA (miRNA)
     - Molecular diagnostics (PCR, RFLP)
     - Molybdenum cofactor deficiency
  - FILE BIO-D020: 10 concepts
     - Neurofibromatosis type 2 (NF2)
     - Niemann-Pick disease
     - Oculocutaneous albinism
     - Pleiotropy
     - Refsum disease
     - Short-chain fatty acids
     - Sirtuins (SIRT1)
     - Sitosterolaemia
     - Telomerase
     - Transposons

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B085-BIO-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B085-BIO-D-part2.jsonl (then part3 and so on).
```

## B086-BIO-D

Biochemistry, go deeper.
Jobs: BIO-D021, BIO-D022, BIO-D023, BIO-D024. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B086-BIO-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B086-BIO-D
SUBJECT: Biochemistry
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE BIO-D021: 10 concepts
     - Uric acid metabolism
     - Vitamin B6 (PLP)
     - Vitamin D activation (calcitriol)
     - Wolman disease (LAL deficiency)
     - X-linked adrenoleukodystrophy
     - Zinc deficiency (acrodermatitis)
     - Acetyl-CoA carboxylase (ACC)
     - Adenosine deaminase (ADA) deficiency
     - Alcohol-induced hypoglycaemia
     - Bilirubin metabolism
  - FILE BIO-D022: 10 concepts
     - Blotting techniques
     - Cholesterol biosynthesis
     - Collagen and elastin synthesis
     - CRISPR-Cas9
     - Cystinuria
     - Ehlers-Danlos syndrome
     - Fabry disease
     - Fragile X syndrome
     - Glycogen synthesis and breakdown
     - Hardy-Weinberg equilibrium
  - FILE BIO-D023: 10 concepts
     - Hartnup disease
     - HDL metabolism (Tangier, LCAT)
     - Heme biosynthesis
     - Hepcidin and iron regulation
     - Hereditary fructose intolerance (HFI)
     - Homocystinuria
     - Hormone-sensitive lipase
     - Hyperlipoproteinaemia (types I, III)
     - I-cell disease (mucolipidosis II)
     - Lesch-Nyhan syndrome
  - FILE BIO-D024: 10 concepts
     - Menkes disease (ATP7A)
     - Methionine cycle and homocysteine
     - Methylmalonic acidemia
     - Mucopolysaccharidoses (MPS)
     - p53 and Li-Fraumeni syndrome
     - Pantothenic acid (vitamin B5)
     - PCR (polymerase chain reaction)
     - Pompe disease (GSD II)
     - Pyrimidine synthesis and catabolism
     - Pyruvate carboxylase and anaplerosis

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B086-BIO-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B086-BIO-D-part2.jsonl (then part3 and so on).
```

## B087-BIO-D

Biochemistry, go deeper.
Jobs: BIO-D025, BIO-D026, BIO-D027, BIO-D028. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B087-BIO-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B087-BIO-D
SUBJECT: Biochemistry
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE BIO-D025: 10 concepts
     - Selenium (trace element)
     - Steroidogenesis and CAH
     - Ubiquitin-proteasome system
     - Vitamin E (tocopherol)
     - Vitamin K
     - X-chromosome inactivation (Barr body)
     - X-linked inheritance
     - Xeroderma pigmentosum
     - 2,3-BPG and RBC glycolysis
     - Abetalipoproteinaemia
  - FILE BIO-D026: 10 concepts
     - Acute intermittent porphyria
     - Alkaptonuria
     - Amino acid derivatives
     - Carnitine shuttle and CPT deficiency
     - Epigenetics and chromatin
     - Galactosaemia (classic, GALT)
     - GLUT transporters
     - Huntington disease
     - Lynch syndrome (HNPCC)
     - Maple syrup urine disease (MSUD)
  - FILE BIO-D027: 10 concepts
     - McArdle disease (GSD V)
     - Mitochondrial inheritance and MERRF
     - Niacin (vitamin B3) deficiency
     - Phenylketonuria (PKU)
     - Polyol pathway (sorbitol)
     - Prader-Willi syndrome
     - Pyruvate dehydrogenase complex (PDC)
     - Retinoblastoma (RB) protein
     - Tay-Sachs disease (GM2)
     - Transamination and deamination
  - FILE BIO-D028: 10 concepts
     - Transcription and splicing
     - Vitamin A and xerophthalmia
     - Warburg effect (aerobic glycolysis)
     - Zellweger syndrome (peroxisomal)
     - Amino acid properties
     - Beta-oxidation and MCAD deficiency
     - Bile acid synthesis
     - DNA replication enzymes
     - Duchenne muscular dystrophy
     - Enzyme kinetics (Km, Vmax, inhibition)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B087-BIO-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B087-BIO-D-part2.jsonl (then part3 and so on).
```

## B088-BIO-D

Biochemistry, go deeper.
Jobs: BIO-D029, BIO-D030. About 45 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B088-BIO-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B088-BIO-D
SUBJECT: Biochemistry
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE BIO-D029: 10 concepts
     - Gluconeogenesis
     - Glycolysis regulation (PFK-1)
     - Osteogenesis imperfecta (OI)
     - Porphyria cutanea tarda
     - TCA cycle
     - Vitamin C (ascorbic acid) and scurvy
     - Von Gierke disease (GSD I)
     - Cystic fibrosis (CFTR)
     - Lipoproteins and apolipoproteins
     - Translation (protein synthesis)
  - FILE BIO-D030: 6 concepts
     - G6PD deficiency and HMP shunt
     - Ketone bodies
     - Thiamine and Wernicke encephalopathy
     - Electron transport chain
     - Urea cycle and hyperammonemia
     - Vitamin B12 (cobalamin) deficiency

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Biochemistry",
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
1. Create one downloadable file named B088-BIO-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B088-BIO-D-part2.jsonl (then part3 and so on).
```

## B089-ANT-R

Anatomy, new concepts.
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

## B090-ANT-R

Anatomy, new concepts.
Jobs: ANT-R005, ANT-R006, ANT-R007, ANT-R008. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B090-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B090-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R005: TOPIC "General embryology", part 2 of 3, COUNT 15
  - FILE ANT-R006: TOPIC "General embryology", part 3 of 3, COUNT 15
  - FILE ANT-R007: TOPIC "Histology", part 1 of 3, COUNT 15
  - FILE ANT-R008: TOPIC "Histology", part 2 of 3, COUNT 15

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
1. Create one downloadable file named B090-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B090-ANT-R-part2.jsonl (then part3 and so on).
```

## B091-ANT-R

Anatomy, new concepts.
Jobs: ANT-R009, ANT-R010, ANT-R011, ANT-R012. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B091-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B091-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R009: TOPIC "Histology", part 3 of 3, COUNT 15
  - FILE ANT-R010: TOPIC "Upper limb", part 1 of 3, COUNT 15
  - FILE ANT-R011: TOPIC "Upper limb", part 2 of 3, COUNT 15
  - FILE ANT-R012: TOPIC "Upper limb", part 3 of 3, COUNT 15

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
1. Create one downloadable file named B091-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B091-ANT-R-part2.jsonl (then part3 and so on).
```

## B092-ANT-R

Anatomy, new concepts.
Jobs: ANT-R013, ANT-R014, ANT-R015, ANT-R016. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B092-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B092-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R013: TOPIC "Lower limb", part 1 of 3, COUNT 15
  - FILE ANT-R014: TOPIC "Lower limb", part 2 of 3, COUNT 15
  - FILE ANT-R015: TOPIC "Lower limb", part 3 of 3, COUNT 15
  - FILE ANT-R016: TOPIC "Thorax", part 1 of 2, COUNT 15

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
1. Create one downloadable file named B092-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B092-ANT-R-part2.jsonl (then part3 and so on).
```

## B093-ANT-R

Anatomy, new concepts.
Jobs: ANT-R017, ANT-R018, ANT-R019, ANT-R020. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B093-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B093-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R017: TOPIC "Thorax", part 2 of 2, COUNT 15
  - FILE ANT-R018: TOPIC "Abdomen", part 1 of 2, COUNT 15
  - FILE ANT-R019: TOPIC "Abdomen", part 2 of 2, COUNT 15
  - FILE ANT-R020: TOPIC "Pelvis and perineum", part 1 of 2, COUNT 15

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
1. Create one downloadable file named B093-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B093-ANT-R-part2.jsonl (then part3 and so on).
```

## B094-ANT-R

Anatomy, new concepts.
Jobs: ANT-R021, ANT-R022, ANT-R023, ANT-R024. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B094-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B094-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R021: TOPIC "Pelvis and perineum", part 2 of 2, COUNT 15
  - FILE ANT-R022: TOPIC "Head and neck", part 1 of 2, COUNT 15
  - FILE ANT-R023: TOPIC "Head and neck", part 2 of 2, COUNT 15
  - FILE ANT-R024: TOPIC "Neuroanatomy", part 1 of 2, COUNT 15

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
1. Create one downloadable file named B094-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B094-ANT-R-part2.jsonl (then part3 and so on).
```

## B095-ANT-R

Anatomy, new concepts.
Jobs: ANT-R025, ANT-R026, ANT-R027. About 126 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B095-ANT-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B095-ANT-R
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-R025: TOPIC "Neuroanatomy", part 2 of 2, COUNT 15
  - FILE ANT-R026: TOPIC "Genetics", part 1 of 2, COUNT 15
  - FILE ANT-R027: TOPIC "Genetics", part 2 of 2, COUNT 15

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
1. Create one downloadable file named B095-ANT-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B095-ANT-R-part2.jsonl (then part3 and so on).
```

## B096-ANT-D

Anatomy, go deeper.
Jobs: ANT-D028, ANT-D029, ANT-D030, ANT-D031. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B096-ANT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B096-ANT-D
SUBJECT: Anatomy
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ANT-D028: 10 concepts
     - Fetal circulation remnants
     - Hand intrinsic muscles
     - Hip joint ligaments
     - Adrenal gland embryology
     - Area postrema
     - Axillary artery injury
     - Benedikt syndrome
     - Brown-Sequard syndrome
     - Cardiac muscle histology
     - Couinaud segments
  - FILE ANT-D029: 10 concepts
     - Cranial parasympathetic ganglia
     - CSF pathways
     - Cubital fossa
     - Dorsalis pedis artery
     - Hypoglossal nerve palsy
     - Infrahyoid muscles
     - Internal iliac artery
     - Kiesselbach plexus
     - Lower limb lymphatic drainage
     - Medial medullary syndrome
  - FILE ANT-D030: 10 concepts
     - Meralgia paresthetica
     - Microglia origin
     - Millard-Gubler syndrome
     - Muscles of mastication
     - Notochord remnant
     - Papez circuit
     - Peripheral nerve layers
     - Pleura and intercostal space
     - Posterior cricoarytenoid (PCA)
     - Prostate zones (McNeal)
  - FILE ANT-D031: 10 concepts
     - Rectus sheath
     - Respiratory bronchiole histology
     - Small intestine histology
     - Spinal accessory nerve injury
     - Subtalar joint
     - Thoracic outlet syndrome
     - Thymus
     - Thyroid isthmus
     - Transitional epithelium
     - Ureter in pelvic surgery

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
1. Create one downloadable file named B096-ANT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B096-ANT-D-part2.jsonl (then part3 and so on).
```

## B097-ANT-D

Anatomy, go deeper.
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

## B098-ANT-D

Anatomy, go deeper.
Jobs: ANT-D036, ANT-D037. About 39 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B098-ANT-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B098-ANT-D
SUBJECT: Anatomy
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE ANT-D036: 10 concepts
     - Midgut: rotation and derivatives
     - Neural tube and neural crest
     - Pelvic floor and perineum
     - Portal vein
     - Radial nerve injury
     - Salivary glands
     - Inguinal canal and hernia
     - Mediastinum
     - Meninges and skull base
     - Ulnar nerve injury
  - FILE ANT-D037: 4 concepts
     - Cerebellum
     - Median nerve injury
     - Pharyngeal arches and pouches
     - Sciatic nerve and branches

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
1. Create one downloadable file named B098-ANT-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B098-ANT-D-part2.jsonl (then part3 and so on).
```

## B099-ANT-I

Anatomy, images.
Jobs: ANT-I038, ANT-I039, ANT-I040, ANT-I041. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B099-ANT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B099-ANT-I
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-I038: TOPIC "General anatomy", COUNT 10
  - FILE ANT-I039: TOPIC "General embryology", COUNT 10
  - FILE ANT-I040: TOPIC "Histology", COUNT 10
  - FILE ANT-I041: TOPIC "Upper limb", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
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
1. Create one downloadable file named B099-ANT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B099-ANT-I-part2.jsonl (then part3 and so on).
```

## B100-ANT-I

Anatomy, images.
Jobs: ANT-I042, ANT-I043, ANT-I044, ANT-I045. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B100-ANT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B100-ANT-I
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-I042: TOPIC "Lower limb", COUNT 10
  - FILE ANT-I043: TOPIC "Thorax", COUNT 10
  - FILE ANT-I044: TOPIC "Abdomen", COUNT 10
  - FILE ANT-I045: TOPIC "Pelvis and perineum", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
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
1. Create one downloadable file named B100-ANT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B100-ANT-I-part2.jsonl (then part3 and so on).
```

## B101-ANT-I

Anatomy, images.
Jobs: ANT-I046, ANT-I047, ANT-I048, ANT-I049. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B101-ANT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B101-ANT-I
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-I046: TOPIC "Head and neck", COUNT 10
  - FILE ANT-I047: TOPIC "Neuroanatomy", COUNT 10
  - FILE ANT-I048: TOPIC "Genetics", COUNT 10
  - FILE ANT-I049: TOPIC "General anatomy", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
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
1. Create one downloadable file named B101-ANT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B101-ANT-I-part2.jsonl (then part3 and so on).
```

## B102-ANT-I

Anatomy, images.
Jobs: ANT-I050, ANT-I051, ANT-I052, ANT-I053. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B102-ANT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B102-ANT-I
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-I050: TOPIC "General embryology", COUNT 10
  - FILE ANT-I051: TOPIC "Histology", COUNT 10
  - FILE ANT-I052: TOPIC "Upper limb", COUNT 10
  - FILE ANT-I053: TOPIC "Lower limb", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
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
1. Create one downloadable file named B102-ANT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B102-ANT-I-part2.jsonl (then part3 and so on).
```

## B103-ANT-I

Anatomy, images.
Jobs: ANT-I054, ANT-I055, ANT-I056, ANT-I057. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B103-ANT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B103-ANT-I
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-I054: TOPIC "Thorax", COUNT 10
  - FILE ANT-I055: TOPIC "Abdomen", COUNT 10
  - FILE ANT-I056: TOPIC "Pelvis and perineum", COUNT 10
  - FILE ANT-I057: TOPIC "Head and neck", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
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
1. Create one downloadable file named B103-ANT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B103-ANT-I-part2.jsonl (then part3 and so on).
```

## B104-ANT-I

Anatomy, images.
Jobs: ANT-I058. About 7 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B104-ANT-I.jsonl` and send it to Claude.

```text
You are a research assistant finding openly licensed medical images for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions.

BATCH: B104-ANT-I
SUBJECT: Anatomy
JOBS (do all of them, in this order):
  - FILE ANT-I058: TOPIC "Neuroanatomy", COUNT 10

WHAT TO DO
For each job, find COUNT images that an image-based question in its TOPIC could use: X-rays, CT, MRI, ultrasound, clinical photographs, fundus photos, slit-lamp photos, histology, gross specimens, ECGs, instruments or labelled diagrams. Choose classic, clearly visible examples a student is expected to recognise. Spread images across the topic; no two images of the same finding in one job.

ALLOWED SOURCES ONLY
- Wikimedia Commons (commons.wikimedia.org) files whose licence is CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (read the article's licence line; CC BY-NC and CC BY-ND are NOT allowed).
NOT ALLOWED: Radiopaedia, DermNet, EyeRounds, Google Images, coaching sites, textbooks, Pinterest, any NC (non-commercial) or ND (no-derivatives) licence, any image where a patient could be identified (face, name, tattoo) unless the source states consent.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Anatomy",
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
1. Create one downloadable file named B104-ANT-I.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B104-ANT-I-part2.jsonl (then part3 and so on).
```

## B105-PHY-R

Physiology, new concepts.
Jobs: PHY-R001, PHY-R002, PHY-R003, PHY-R004. About 168 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B105-PHY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B105-PHY-R
SUBJECT: Physiology
JOBS (do all of them, in this order):
  - FILE PHY-R001: TOPIC "General physiology", COUNT 15
  - FILE PHY-R002: TOPIC "Nerve and muscle", COUNT 15
  - FILE PHY-R003: TOPIC "Blood", COUNT 15
  - FILE PHY-R004: TOPIC "Cardiovascular physiology", COUNT 15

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
1. Create one downloadable file named B105-PHY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B105-PHY-R-part2.jsonl (then part3 and so on).
```

## B106-PHY-R

Physiology, new concepts.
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

## B107-PHY-R

Physiology, new concepts.
Jobs: PHY-R009. About 42 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B107-PHY-R.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original questions from your notes, so accuracy, sources and exam relevance matter more than wording.

BATCH: B107-PHY-R
SUBJECT: Physiology
JOBS (do all of them, in this order):
  - FILE PHY-R009: TOPIC "Reproductive physiology", COUNT 15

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
1. Create one downloadable file named B107-PHY-R.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B107-PHY-R-part2.jsonl (then part3 and so on).
```

## B108-PHY-D

Physiology, go deeper.
Jobs: PHY-D010, PHY-D011, PHY-D012, PHY-D013. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B108-PHY-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B108-PHY-D
SUBJECT: Physiology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PHY-D010: 10 concepts
     - Alveolar gas equation
     - Accommodation reflex
     - Aerospace physiology
     - Ageing physiology
     - Alveolar ventilation and dead space
     - Basal ganglia pathways
     - Double Bohr effect (placenta)
     - Growth hormone
     - Liver acinus and hepatic flow
     - Neuromuscular junction
  - FILE PHY-D011: 10 concepts
     - Adrenal medulla catecholamines
     - Appetite hormones (ghrelin, leptin)
     - Auditory pathway and middle ear
     - Blood-brain barrier and CSF
     - Body fluid compartments
     - Cardiac action potential
     - Cardiac conduction and pacemaker
     - Cell junctions
     - Circadian rhythm and melatonin
     - Cortisol and adrenal androgens
  - FILE PHY-D012: 10 concepts
     - Electromyography and muscle disease
     - Feedback and feedforward control
     - Fetal circulation shunts
     - Gas diffusion and DLCO
     - Gastric motility and emptying
     - Glomerular filtration (GFR)
     - Glucagon and counter-regulation
     - Hypocalcaemia and tetany
     - Laplace law (wall stress)
     - Oogenesis and fertilisation
  - FILE PHY-D013: 10 concepts
     - Oxygen content and Hb derivatives
     - Shock and cardiac tamponade
     - Spermatogenesis and sperm function
     - Spinal reflexes
     - Taste and smell
     - Thick ascending limb (NKCC2)
     - Vestibular system
     - Arterial compliance and pulse
     - Bile salts and fat digestion
     - Cortical areas and syndromes

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Physiology",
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
1. Create one downloadable file named B108-PHY-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B108-PHY-D-part2.jsonl (then part3 and so on).
```

## B109-PHY-D

Physiology, go deeper.
Jobs: PHY-D014, PHY-D015, PHY-D016, PHY-D017. About 112 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B109-PHY-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B109-PHY-D
SUBJECT: Physiology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PHY-D014: 10 concepts
     - Energy expenditure and metabolism
     - Erection and ejaculation
     - Glycoprotein hormones and inhibin
     - High altitude physiology
     - Hippocampus, LTP and memory
     - Hypothalamic nuclei and pituitary
     - Male reproductive hormones
     - Membrane transport
     - Micturition and urinary outflow
     - Motor units and fibre types
  - FILE PHY-D015: 10 concepts
     - Pain modulation
     - Potassium homeostasis
     - Pulmonary circulation
     - Pulmonary surfactant
     - Renal acid-base handling
     - Renal clearance
     - Autonomic nervous system
     - Carbon dioxide transport
     - Cardiac cycle and JVP
     - Cardiac output and venous return
  - FILE PHY-D016: 10 concepts
     - Cochlea: transduction and tonotopy
     - Countercurrent multiplier
     - Enteric nervous system reflexes
     - Frank-Starling law and contractility
     - Haematopoiesis and blood cells
     - Heart sounds: S2 and S4
     - Hypoxia and cyanosis
     - Insulin secretion
     - Membrane fluidity and trafficking
     - Muscle spindle and Golgi tendon organ
  - FILE PHY-D017: 10 concepts
     - Nerve action potential
     - Oxygen–haemoglobin dissociation curve
     - Renal autoregulation and TGF
     - Sleep physiology
     - Somatosensory pathways
     - Swallowing, saliva and achalasia
     - Thermoregulation
     - V/Q mismatch and shunt
     - Blood pressure, flow and resistance
     - Chemical synapse transmission

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Physiology",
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
1. Create one downloadable file named B109-PHY-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B109-PHY-D-part2.jsonl (then part3 and so on).
```

## B110-PHY-D

Physiology, go deeper.
Jobs: PHY-D018. About 28 questions once checked.
Run in ChatGPT agent mode (or a normal chat with web search on). Copy everything inside the box.
Save the file it returns as `B110-PHY-D.jsonl` and send it to Claude.

```text
You are a medical research assistant building source notes for an original NEET-PG and INI-CET question bank in India. You are NOT writing questions; another system writes original, harder questions from your notes, so accuracy, sources and depth matter more than wording.

BATCH: B110-PHY-D
SUBJECT: Physiology
JOBS (do all of them, in this order). Each job lists concepts our bank already covers at a basic level:
  - FILE PHY-D018: 10 concepts
     - Local blood flow control
     - Ovarian steroid synthesis
     - Pancreatic and duodenal secretion
     - Proximal tubule transport
     - Retinal phototransduction
     - Small bowel motility (MMC)
     - Smooth muscle contraction
     - Spirometry and airway mechanics
     - Thyroid hormones
     - Vasopressin (ADH)

WHAT TO DO
For every concept listed, go deeper than the basics: the details, exceptions, comparisons, staging, management steps, numbers and clinical scenarios that NEET-PG and INI-CET use to make hard questions. Write one JSON line per concept, using the concept name exactly as listed.

Each line must have exactly these fields:
{"file": "<the job's FILE>",
 "subject": "Physiology",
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
1. Create one downloadable file named B110-PHY-D.jsonl containing every line from every job, one JSON object per line, nothing else in the file. If you cannot create files, put the lines in one plain code block instead.
2. After the file, write a short summary table: job, lines written, lines asked for, and anything you skipped and why.
3. If you run out of room or time, stop only at the end of a job, give the file so far, and write "STOPPED AFTER <job FILE>". When I reply "continue", carry on from the next job and give a new file with only the new lines, named B110-PHY-D-part2.jsonl (then part3 and so on).
```
