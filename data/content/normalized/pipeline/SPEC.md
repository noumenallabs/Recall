# Recall question-bank normalisation: instructions for agents

## Why
The raw bank is a pile of single MCQs. The "Traps found" UX is built on **concepts**:
- After a Grand Test, a student types 2–3 letters of a concept ("wenck", "LAD", "HCO3") to log a confident miss.
- That concept then becomes a daily phone card: a short **note** (core idea + the trap), then a vignette MCQ answered in one tap.
- A concept needs ≥3 practice questions plus ≥2 unseen retest questions.
- Phone: 360×780, one hand, 16 px type.
Your job is to reshape the raw data into that form **without changing any medical fact or answer key**.

## Hard rules (break one and the output is discarded)
1. **Never change which option is correct.** Never change a medical fact, number, drug, dose or guideline. If you think a key or fact is wrong, **flag it** and leave it as it is.
2. **Never invent content.** Every sentence you write must be supported by text already in the item: stem, options, rationales, note, trap.
3. Keep every `id` exactly as given. Output exactly one record per input item, in the same order.
4. Write ONLY to the output path you are given. Never edit repository files. Don't use memory or task-suggestion tools.
5. Output must be valid JSON Lines: one JSON object per line, no comments, no trailing commas. Run the validator command you are given and fix every error before you finish.

## Subjects: use exactly one of these 19 (NEET PG / NMC)
Anatomy, Physiology, Biochemistry, Pathology, Microbiology, Pharmacology, Forensic Medicine, Community Medicine, ENT, Ophthalmology, Medicine, Surgery, Obstetrics & Gynaecology, Pediatrics, Orthopaedics, Dermatology, Psychiatry, Anaesthesia, Radiology.
- Choose by what the question tests, not by the file name or the existing `subject` field. These are often wrong: microbiology is labelled Pathology; OBG, Peds, PSM and Surgery are labelled Medicine; biochemistry is labelled Physiology.
- Rules for questions that could go to two subjects:
  - A drug's mechanism or adverse effect goes to Pharmacology. The same drug as the management step in a clinical case goes to the clinical subject.
  - An organism's lab identification or culture goes to Microbiology. Disease management goes to the clinical subject.
  - Vaccination schedules, epidemiology, biostatistics and national programmes go to Community Medicine. Population genetics (Hardy-Weinberg) and inheritance mechanisms go to Biochemistry.
  - Poisoning and antidotes (toxicology) go to Forensic Medicine.
  - Molecular biology, metabolism, vitamins and genetics mechanisms go to Biochemistry.

## Concepts: what a good concept is
- **One nameable entity that a student would type after missing a question:** one disease, drug, drug class, organism, structure, law, test or criterion set. Good examples: "Wenckebach (Mobitz I)", "Loop diuretics", "Digoxin toxicity", "Brachial plexus: Erb's palsy", "Jones criteria".
- **Bad: bundles.** For example "Pharmacokinetics: Vd, CL, t½, loading & maintenance dose" is several concepts: "Volume of distribution", "Loading vs maintenance dose", "Zero-order kinetics".
- **Bad: too narrow.** A single fact ("Drug of choice for X in pregnancy") belongs under its disease or drug.
- **Rule of thumb: disease or drug level, the way a standard textbook index would list it.** Aim for concepts that would gather 4–15 questions across the whole bank.
- `concept` title is ≤40 characters, in plain English, with standard capitalisation. Put the common abbreviation in brackets if one exists: "Acute kidney injury (AKI)".
- `aliases` are 2–5 strings a student would actually type:
  - abbreviations, eponyms and common misspellings
  - alternative names
  - ion or formula forms ("HCO3", "bicarb")
  
  Lowercase, each ≤25 characters.

## Pass 1: per-question tagging (one record per question)
Output fields:
```json
{"id":"W5E001","subject":"Microbiology","concept":"Steam sterilisation (autoclave)","aliases":["autoclave","moist heat","bowie dick"],"kind":"trap","flags":[],"note":""}
```
- `kind`:
  - `"trap"` when a well-prepared student could confidently pick a specific wrong option (a classic confusion or exception);
  - `"recall"` when it is a plain fact lookup.
- `flags`: a script already detects `negative_stem`, `aota` and `image_ref` mechanically, so you may skip those three. Spend your judgement on `key_doubtful`, `multi_key`, `title_mismatch`, `weak_distractor` and `outdated`.
- `flags` lists zero or more of these codes. Flag only when you are fairly confident:
  - `key_doubtful`: you believe the keyed answer may be wrong or outdated. Put a one-line reason in `note`. Remember that guidelines change: WHO 2018 leprosy MDT uses 3 drugs for both PB and MB; Jones criteria 2015 treat monoarthritis as major in high-risk populations. If unsure, don't flag.
  - `multi_key`: the keyed option names two or more answers ("X or Y", "A and B") for a singular question.
  - `negative_stem`: EXCEPT / NOT / false / incorrect.
  - `aota`: an "all/none of the above" or "both" option.
  - `image_ref`: refers to an image, ECG, X-ray or figure that isn't present.
  - `title_mismatch`: the item's `title` doesn't describe the stem.
  - `weak_distractor`: at least one wrong option is an obvious giveaway.
  - `outdated`: relies on guidance you believe is superseded (reason in `note`).
- `note` is empty unless a flag needs a reason. Maximum 140 characters.

## Pass 2: concept spine (per subject)
You get every distinct concept proposed in pass 1 for one subject, with counts and sample question titles, plus any legacy concepts (old bundled notes) for that subject. Output a JSON object:
```json
{"subject":"Pharmacology",
 "concepts":[{"conceptId":"PHA-loop-diuretics","title":"Loop diuretics","aliases":["furosemide","lasix","nkcc2","loop"],"mergedFrom":["Loop diuretics","Furosemide ototoxicity","Loop diuretic mechanism"]}],
 "legacyMap":[{"legacyUnitId":"PH01","conceptIds":["PHA-volume-of-distribution","PHA-loading-maintenance-dose"]}]}
```
- Merge synonyms and near-duplicates. Split bundles. Lift too-narrow items to their disease or drug.
- `conceptId` = three-letter subject code + `-` + a kebab-case slug, unique.

  | Subject | Code | Subject | Code | Subject | Code |
  |---|---|---|---|---|---|
  | Anatomy | ANA | Community Medicine | COM | Pediatrics | PED |
  | Physiology | PHY | ENT | ENT | Orthopaedics | ORT |
  | Biochemistry | BIO | Ophthalmology | OPH | Dermatology | DER |
  | Pathology | PAT | Medicine | MED | Psychiatry | PSY |
  | Microbiology | MIC | Surgery | SUR | Anaesthesia | ANE |
  | Pharmacology | PHA | Obstetrics & Gynaecology | OBG | Radiology | RAD |
  | Forensic Medicine | FMT | | | | |

- Every proposed concept string must appear in exactly one `mergedFrom`, OR in `wrongSubject` (below).
- **Merge hard.** Pass 1 named concepts one question at a time, so most proposals hold only 1 or 2 questions. Group them at the level a textbook chapter subheading or index entry would use: one disease, one drug or drug class, one organism, one structure, one law or scoring system. A good concept here typically gathers 3–15 proposals. Expect roughly one final concept per 2.5–4 proposals. Don't create catch-alls ("Miscellaneous", "Pharmacology basics").
- Use the `count` field: a final concept with ≥4 questions is useful; one with 1 question is acceptable only when nothing sensible absorbs it.
- `aliases`: 2–6 lowercase search strings for the final concept, taken from the proposals' aliases where possible.
- `wrongSubject`: an optional list of `{"concept": "<proposed string>", "subject": "<correct subject>"}` for proposals clearly filed under the wrong subject. Example: "Magnesium sulphate toxicity" filed under Forensic Medicine belongs to Obstetrics & Gynaecology. Use it sparingly.
- Write your output as one JSON file. Build it incrementally if it is large: for example, write a Python script that assembles the dict and dumps it.

## Pass 3: card notes (per concept)
For each concept you get its questions (stems, options, rationales) and any legacy note or trap text. Output one record per concept:
```json
{"conceptId":"PHA-loop-diuretics","core":"…","trap":"…","sourceIds":["PH05-N","W5D112","W5D113"]}
```
- `core` is ≤350 characters: the one idea a student needs, in plain sentences. No lists and no bracket clutter.
- `trap` is ≤160 characters and starts with "Trap: ". It names the confident wrong belief and the correction.
- Use only facts present in the source texts listed in `sourceIds`. If the sources don't support a trap, set `trap` to "".
- Write ions and units in Unicode: K⁺, Ca²⁺, HCO₃⁻, °C, µg, ≥, ≤, →.
- Input format: each concept line has `questions`. Each option is shown as "<marker> <option text> — <rationale>", where the marker `*` marks the keyed (correct) option. It may also have `legacy` notes. Your card must agree with every keyed answer. If two sources conflict, write only what they agree on and leave the conflicting point out.
- `sourceIds` lists the question ids and legacy ids (e.g. "PH01-N") you actually drew on.
- Write the card for the **concept as titled**, not just for the one question. If the sources cover only one facet (e.g. one drug's adverse effect), write about that facet in a way that still reads as a card about the concept.
- Optional `misfiled`: a list of question or legacy ids given to this concept that are clearly about a different concept. Ignore those when writing the card.
- Output: one JSON object per input line, same order, as JSON Lines.

## Style for anything you write
UK/Indian medical English, present tense, no hedging words ("basically", "simply"), no exclamation marks, no emoji.
