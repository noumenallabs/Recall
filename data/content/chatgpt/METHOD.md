# Normalising a ChatGPT batch (run it in Antigravity or any agent IDE)

Scripts do everything mechanical. The agent only does the judgement steps (passes 1–3), and a validator checks every file it writes. Claude reviews the result before anything is imported.

Rules for the agent, every pass:
- Read `pipeline/SPEC.md` first and follow it exactly.
- Never change a stem, an option or an answer key. Write only the output file named in the prompt.
- Run the validator named in the prompt and fix errors until it prints `OK`.
- One file per agent run. Running 2–3 at the same time is fine.

All commands run from `data/content/chatgpt/pipeline` with `python3 -I`. `B` is the batch code (W01 now; W02, W03… later).

## 0. Setup
```bash
git fetch origin claude/focused-lovelace-7h1stv
git checkout claude/focused-lovelace-7h1stv
git pull
cd data/content/chatgpt/pipeline
```

## 1. Intake (script; new batches only — W01 is done)
Save the zip as `data/content/chatgpt/W02/raw.zip`, then:
```bash
python3 -I convert.py W02
python3 -I prep1.py W02
```
`W02/intake.json` shows checksum failures, the format mix, flags and repeats. Batches made with prompt 5 (`recall-bank/2`) tag themselves, so pass 1 is already filled in; no agent is needed until pass 3:
```bash
python3 -I salvage1.py W03   # takes pass 1 from the batch's own tags
python3 -I prep2.py W03
python3 -I auto2.py W03      # pass 2 by script: the writer already linked existing concepts by id
for c in ANE DER ENT FMT ORT PSY RAD; do python3 -I val2.py W03 $c; done
python3 -I merge.py W03
python3 -I prep3.py W03
```
Then go to step 4 (cards).

## 2. Pass 1: tagging (agent)
```bash
python3 -I salvage1.py W01
```
This keeps every valid record in `W01/pass1/good.jsonl` and writes what is left to `W01/pass1/redo-NN.jsonl`. **W01 now: 5,246 done, 1,754 left in redo-01 … redo-08.**

Prompt for each redo file (change NN):
```
Read data/content/chatgpt/pipeline/SPEC.md once and follow it exactly (Pass 1).
Input: data/content/chatgpt/W01/pass1/redo-NN.jsonl (mixed subjects; `*` marks the keyed option).
Existing concepts: data/content/chatgpt/W01/pass1/concepts-<CODE>.txt for each record's subject
(ANA Anatomy, PHY Physiology, BIO Biochemistry, PAT Pathology, PED Pediatrics, OPH Ophthalmology,
COM Community Medicine). Search them with grep; don't read them whole.
Output: data/content/chatgpt/W01/pass1/out-redo-NN.jsonl, one record per input line, same order.
Work 25 input lines at a time and append each chunk's records.
Then run: cd data/content/chatgpt/pipeline && python3 -I val1.py W01 redo-NN
Fix every error and re-run until it prints OK.
```
When all have run, run `python3 -I salvage1.py W01` again. Repeat until it prints `to redo 0`.

## 3. Pass 2: merge new concepts (agent, 7 runs: ANA BIO COM OPH PAT PED PHY)
```bash
python3 -I prep2.py W01
```
Prompt (change CODE):
```
Read data/content/chatgpt/pipeline/SPEC.md once and follow it exactly (Pass 2).
Input: data/content/chatgpt/W01/pass2/in-CODE.json
Output: data/content/chatgpt/W01/pass2/out-CODE.json (build it with a short Python script).
Then run: cd data/content/chatgpt/pipeline && python3 -I val2.py W01 CODE
Fix every error and re-run until it prints OK.
```
Then:
```bash
python3 -I merge.py W01
python3 -I prep3.py W01
```
`merge.py` must print `unmapped 0`. `prep3.py` only queues new concepts with at least 3 questions that are not low-yield.

## 4. Pass 3: concept cards (agent, one run per in-NN file)
Prompt (change NN):
```
Read data/content/chatgpt/pipeline/SPEC.md once and follow it exactly (Pass 3).
Input: data/content/chatgpt/W01/pass3/in-NN.jsonl
Output: data/content/chatgpt/W01/pass3/out-NN.jsonl, one line per input line, same order.
Work 10 input lines at a time and append.
Then run: cd data/content/chatgpt/pipeline && python3 -I val3.py W01 NN
Fix every error and re-run until it prints OK.
```

## 5. Build and test (script)
```bash
python3 -I build.py W01
python3 -I covered.py
cd /path/to/Recall
node ops/import-traps-bank.mjs --dry-run
npm test
```
`build.py` refuses to write anything if a key or any wording differs from the raw zip. It updates `data/content/normalized/` and writes `W01/REPORT.md`. `covered.py` refreshes the do-not-repeat lists for the next ChatGPT prompt.

## 6. Hand back
Commit and push to `claude/focused-lovelace-7h1stv`, then tell Claude. Claude reviews:
- the validators and the build checks;
- a sample of tags and merges;
- the cards against their keys;
- the report.

Claude then opens a PR. Importing to the database needs your OK.
