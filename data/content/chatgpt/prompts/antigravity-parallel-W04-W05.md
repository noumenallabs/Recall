# Two Antigravity agents in parallel: A = W04 cards, B = W05 pass 2

## Agent A: W04 concept cards

Repo: noumenallabs/Recall, branch claude/focused-lovelace-7h1stv. Pull it first:
  git fetch origin claude/focused-lovelace-7h1stv && git checkout claude/focused-lovelace-7h1stv && git reset --hard origin/claude/focused-lovelace-7h1stv

Another agent works on this branch at the same time. Touch ONLY files under data/content/chatgpt/W04/pass3/.
Before every push: git pull --rebase origin claude/focused-lovelace-7h1stv

Task: concept cards for batch W04 (Pass 3), files 01 to 22. Read data/content/chatgpt/pipeline/SPEC.md
once and follow the Pass 3 section exactly.
For each NN from 01 to 22 (skip any NN whose out file already passes val3.py):
1. Input: data/content/chatgpt/W04/pass3/in-NN.jsonl. Output: data/content/chatgpt/W04/pass3/out-NN.jsonl,
   one line per input line, same order: {"conceptId","core","trap","sourceIds"} (+ optional "misfiled").
   - core ≤350 characters: the one general idea a student needs, plain sentences, no lists. The general
     rule, not the answer to one particular case; do not copy a rationale word for word.
   - trap ≤160 characters, starting "Trap: ": the confident wrong belief and its correction; "" if none.
   - Use only facts in the given questions; never contradict a keyed answer.
2. Work 10 input lines at a time and append.
3. cd data/content/chatgpt/pipeline && python3 -I val3.py W04 NN — fix until it prints OK.
4. Commit "W04 pass 3: cards NN", pull --rebase, push.
When all 22 print OK, stop and report: cards written, any misfiled ids. Do not run build.py.

## Agent B: W05 pass 2 (match topics to existing concepts)

Repo: noumenallabs/Recall, branch claude/focused-lovelace-7h1stv. Pull it first:
  git fetch origin claude/focused-lovelace-7h1stv && git checkout claude/focused-lovelace-7h1stv && git reset --hard origin/claude/focused-lovelace-7h1stv

Another agent works on this branch at the same time. Touch ONLY files under data/content/chatgpt/W05/pass2/.
Before every push: git pull --rebase origin claude/focused-lovelace-7h1stv

Task: Pass 2 for batch W05, seven subjects: MED MIC OBG PAT PED PHA PHY (skip any whose out file already
passes val2.py). Read data/content/chatgpt/pipeline/SPEC.md once and follow the Pass 2 section exactly.
For each CODE:
1. Input: data/content/chatgpt/W05/pass2/in-CODE.json: `proposed` (topics the writer marked as new, with
   count, aliases, sampleTopics) and `existing` (the subject's concepts, `conceptId | title`).
   Output: data/content/chatgpt/W05/pass2/out-CODE.json in the Pass 2 format.
2. IMPORTANT: the writer did not link existing concepts, so many "new" topics already exist under a
   slightly different name. For EVERY proposed title, search `existing` (grep its key words, British and
   American spellings) before calling it new. Put it in `toExisting` when it is the same topic, even if the
   proposed title adds a qualifier, for example:
     "Multiple Myeloma Pathology"            -> Multiple myeloma
     "Hypertrophic Pyloric Stenosis Nuances" -> Pyloric stenosis
     "Dopamine Agonists in Parkinson"        -> Dopamine agonists
     "Paroxysmal Nocturnal Hemoglobinuria"   -> Paroxysmal nocturnal haemoglobinuria
   Do NOT merge different topics that only look alike: "High anion gap acidosis" is not "Normal anion gap
   acidosis"; "Medical termination of pregnancy (MTP)" is not "Medical disorders in pregnancy".
   Only truly new topics go in `concepts`; merge new near-duplicates with each other. New titles ≤40
   characters, textbook-index style, no qualifiers such as "Nuances", "Pathology", "Diagnosis" or "in kids".
   A new conceptId must not appear anywhere in `existing`.
3. Build the file with a short Python script.
4. cd data/content/chatgpt/pipeline && python3 -I val2.py W05 CODE — fix until it prints OK.
5. Commit "W05 pass 2: CODE", pull --rebase, push.
When all seven print OK, stop and report per subject: proposed, toExisting, new concepts.
If a subject maps fewer than 20 to existing, recheck it once before reporting. Do not run merge.py.
