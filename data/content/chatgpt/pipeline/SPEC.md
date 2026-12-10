# ChatGPT batch normalisation: instructions for AI agents (any model)

The app is a NEET-PG study app built on **concepts**: a student types 2–3 letters of a concept they missed ("wenck", "LAD", "HCO3"); the concept becomes a daily card (short note + trap) and a set of one-tap MCQs.
Your job is to attach new questions to concepts **without changing any medical fact, wording or answer key**.

## Hard rules (break one and the output is discarded)
1. Never change which option is correct, and never rewrite stems or options. If you think a key or fact is wrong, **flag it**.
2. Never invent content. Everything you write must be supported by text in the item.
3. Keep every `id` exactly as given. Output exactly one record per input item, in the same order.
4. Write ONLY to the output path you are given. Don't edit other files. Don't use memory, task or agent tools.
5. Output valid JSON Lines (one JSON object per line). Run the validator you are given and fix every error before you finish.

## Subjects (exactly one of these 19)
Anatomy, Physiology, Biochemistry, Pathology, Microbiology, Pharmacology, Forensic Medicine, Community Medicine, ENT, Ophthalmology, Medicine, Surgery, Obstetrics & Gynaecology, Pediatrics, Orthopaedics, Dermatology, Psychiatry, Anaesthesia, Radiology.
Keep the given subject unless the item clearly tests another one (e.g. a drug mechanism → Pharmacology; organism lab ID → Microbiology; epidemiology/biostatistics/national programmes → Community Medicine; metabolism, vitamins, genetics mechanisms → Biochemistry). Change it rarely.

## Concepts
- A concept is **one nameable entity a student would type after missing a question**: one disease, drug or drug class, organism, structure, nerve, law, test, index or criterion set, at the level a textbook index lists it. Good: "Anterior interosseous nerve", "Retinopathy of prematurity (ROP)", "Vesicoureteral reflux (VUR)", "Sphingolipid metabolism", "Incidence vs prevalence".
- Bad: bundles ("Forearm nerves and muscles"), single facts ("FPL supply"), or vague catch-alls ("Physiology basics").
- **Reuse first.** The file `concepts-<CODE>.txt` lists the subject's existing concepts as `conceptId | title | aliases`. If the item fits one, output `"isNew": false` and `"concept": "<that conceptId>"` (copy it exactly; it must belong to the record's subject). Search the list with grep for key words before creating a new one.
- Otherwise output `"isNew": true`, `"concept"` = a new title (≤40 characters, plain English, common abbreviation in brackets), and `"aliases"`: 2–5 lowercase strings (≤25 chars) a student would type (abbreviations, eponyms, alternative names). Use the **same title** for every item in your batch about the same entity.

## Other fields
- `kind`: `"trap"` when a prepared student could confidently pick a specific wrong option (classic confusion or exception); `"recall"` for a plain fact lookup.
- `yield`: how likely this point is to be tested in NEET-PG / INI-CET.
  - `"high"`: standard textbook fact, commonly examined.
  - `"medium"`: examinable detail found in standard textbooks.
  - `"low"`: research-paper, sub-specialist or niche detail that a NEET-PG paper would not ask (e.g. OCT speckle physics, rare tumour sub-variants, isolated-tissue experiments).
- `flags`: zero or more of:
  - `key_doubtful`: you believe the keyed (`*`) answer may be wrong. Reason in `note`.
  - `outdated`: relies on superseded guidance. Reason in `note`.
  - `weak_distractor`: a wrong option is an obvious giveaway (absurd, or uses "necessarily/always/proves").
  - `multi_key`: more than one option is defensibly correct.
  - `title_mismatch`: the `topic` doesn't describe the stem.
  Scripts already flag negative stems, long stems, longest-option cues and artificial framing; don't repeat those.
- `note`: empty unless a flag needs a reason. ≤140 characters.

## Pass 1 output record
```json
{"id":"W01-AN-001","subject":"Anatomy","concept":"ANA-median-nerve","isNew":false,"kind":"recall","yield":"high","flags":[],"note":""}
{"id":"W01-AN-002","subject":"Anatomy","concept":"Anterior interosseous nerve","isNew":true,"aliases":["ain","aion","kiloh nevin"],"kind":"trap","yield":"high","flags":[],"note":""}
```

## Method
Read the input ~20 lines at a time (`sed -n '1,20p' <file>`), decide each record, and append to the output (first chunk with `cat > out <<'EOF'`, later chunks with `cat >> out <<'EOF'`). Use grep on the concepts file to find existing concepts. When finished, run the validator, fix every error (rewrite the file if needed) and re-run until it prints OK.

Style for anything you write: UK/Indian medical English, no emoji.

## Pass 2: merge new concepts (one subject per run)
Input `W01/pass2/in-<CODE>.json`: `proposed` (new concept titles from pass 1, with `count`, `aliases`, `sampleTopics`) and `existing` (the subject's concepts as `conceptId | title`).
Output `W01/pass2/out-<CODE>.json`, one JSON object:
```json
{"subject":"Anatomy",
 "concepts":[{"conceptId":"ANA-anterior-interosseous-nerve","title":"Anterior interosseous nerve","aliases":["ain","kiloh nevin"],"mergedFrom":["Anterior interosseous nerve","AIN palsy"]}],
 "toExisting":[{"concept":"Median nerve branches","conceptId":"ANA-median-nerve"}],
 "wrongSubject":[{"concept":"Digoxin toxicity","subject":"Pharmacology"}]}
```
- Every proposed string goes in exactly one place: a new concept's `mergedFrom`, `toExisting` (it is really an existing concept), or `wrongSubject` (rarely).
- Merge synonyms and near-duplicates, preferring textbook-index level (one disease, drug class, organism, structure or law). There is no limit on questions per concept: a broader concept is fine when it helps. No catch-alls ("Miscellaneous", "Basics").
- New `conceptId` = subject code + `-` + kebab-case slug; it must not already be in `existing`. `title` ≤40 chars; `aliases` 2–6 lowercase strings ≤25 chars.
- Build the file with a short Python script if it is large, then run `python3 -I val2.py W01 <CODE>` until OK.

## Pass 3: concept cards (new concepts only)
Input `W01/pass3/in-NN.jsonl`: one concept per line with up to 6 questions (`*` marks the keyed option; each option shows its rationale after ` — `).
Output `W01/pass3/out-NN.jsonl`: one line per input line, same order: `{"conceptId","core","trap","sourceIds"}` plus optional `"misfiled"`.
- `core` ≤350 characters: the one idea a student needs, plain sentences, no lists.
- `trap` ≤160 characters, starts with `Trap: `: the confident wrong belief and its correction; `""` if the sources show none.
- Use only facts in the given questions; never contradict a keyed answer. `sourceIds` = the question ids you used. `misfiled` = ids clearly about another concept.
- Unicode ions and units: K⁺, Ca²⁺, HCO₃⁻, °C, µg, ≥, ≤, →.
- Run `python3 -I val3.py W01 NN` until OK.
