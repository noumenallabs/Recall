Repo: noumenallabs/Recall, branch claude/focused-lovelace-7h1stv. Pull it first:
  git fetch origin claude/focused-lovelace-7h1stv && git checkout claude/focused-lovelace-7h1stv && git reset --hard origin/claude/focused-lovelace-7h1stv

Read data/content/chatgpt/pipeline/SPEC.md once. Work through the steps below in order. Each step says how
to tell it is already done: skip finished steps, so this task can resume after a break. Commit and push to
claude/focused-lovelace-7h1stv after every step (and after every file in steps 1, 4 and 6).
Always run the scripts from data/content/chatgpt/pipeline with `python3 -I`.

## Step 1. W04 concept cards (Pass 3), files 01–22
Done when `python3 -I val3.py W04 NN` prints OK for every NN 01–22.
For each NN: input W04/pass3/in-NN.jsonl, output W04/pass3/out-NN.jsonl, one line per input line, same order:
{"conceptId","core","trap","sourceIds"} (+ optional "misfiled").
- core ≤350 characters: the one general idea a student needs, plain sentences, no lists. The general rule,
  not the answer to one particular case; do not copy a rationale word for word.
- trap ≤160 characters, starting "Trap: ": the confident wrong belief and its correction; "" if none.
- Use only facts in the given questions; never contradict a keyed answer.
Work 10 input lines at a time and append. Run val3.py and fix until OK. Commit "W04 pass 3: cards NN".

## Step 2. Build W04 (scripts only)
Done when data/content/chatgpt/W04/REPORT.md exists.
  python3 -I build.py W04
  python3 -I covered.py
If build.py prints "REFUSING TO BUILD", stop and report the message; do not edit any question.
Commit "Build batch W04".

## Step 3. W05 intake (scripts only; needs step 2)
Done when data/content/chatgpt/W05/pass2/in-MED.json exists.
  python3 -I convert.py W05
  python3 -I prep1.py W05
  python3 -I salvage1.py W05      (must print: good 7000 of 7000)
  python3 -I prep2.py W05
Commit "Take in batch W05".

## Step 4. W05 Pass 2: match topics to existing concepts (7 runs)
Codes: MED MIC OBG PAT PED PHA PHY. Done when `python3 -I val2.py W05 CODE` prints OK for all seven.
Input W05/pass2/in-CODE.json: `proposed` (topic titles the writer marked as new, with count, aliases,
sampleTopics) and `existing` (the subject's concepts, `conceptId | title`).
Output W05/pass2/out-CODE.json in the Pass 2 format of SPEC.md.
IMPORTANT for W05: the writer did not link existing concepts, so many "new" topics already exist under a
slightly different name. For EVERY proposed title, search `existing` (grep for its key words, with British
and American spellings) before calling it new. Put it in `toExisting` when it is the same topic, even if the
proposed title adds a qualifier, for example:
  "Multiple Myeloma Pathology"            -> Multiple myeloma
  "Hypertrophic Pyloric Stenosis Nuances" -> Pyloric stenosis
  "Dopamine Agonists in Parkinson"        -> Dopamine agonists
  "Paroxysmal Nocturnal Hemoglobinuria"   -> Paroxysmal nocturnal haemoglobinuria
Do NOT merge different topics that only look alike: "High anion gap acidosis" is not "Normal anion gap
acidosis"; "Medical termination of pregnancy (MTP)" is not "Medical disorders in pregnancy".
Only truly new topics go in `concepts`; merge new near-duplicates with each other. New titles ≤40 characters,
textbook-index style, no qualifiers such as "Nuances", "Pathology", "Diagnosis" or "in kids".
Build each file with a short Python script, run val2.py and fix until OK. Commit "W05 pass 2: CODE".
Then:
  python3 -I merge.py W05         (must print: unmapped 0)
  python3 -I prep3.py W05
Commit "W05 merge and pass 3 inputs".

## Step 5. Report the Pass 2 result
Print, per subject: proposed, toExisting, new concepts. If any subject maps fewer than 20 to existing,
recheck that subject once more before going on.

## Step 6. W05 concept cards (Pass 3)
For every W05/pass3/in-NN.jsonl: exactly as step 1, with W05 in place of W04. Done when val3.py prints OK for
every file. Commit "W05 pass 3: cards NN".

## Stop
Do not build W05 (Claude splits the bank file first). Report: steps done, W04 build numbers, W05 pass 2
numbers per subject, W05 cards written, and any misfiled ids.
