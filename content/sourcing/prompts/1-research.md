# Prompt 1: Research new concepts

Use for work-list rows with prompt `1-research`. Run in ChatGPT with **web search on**.
Run all parts of one topic in the **same chat**: for part 2, send "Next 15 for the same topic, no repeats." and keep the same format.

Copy everything below the line. Fill in the four lines at the top from the work list, and paste the subject's list from `existing/<subject>.txt` where it says.

---

```text
FILE: RAD-R001
SUBJECT: Radiology
TOPIC: Radiation physics and protection
COUNT: 15

ALREADY IN OUR BANK (do not return these as concepts):
<paste the lines of existing/<subject>.txt here>

You are writing research notes for an original NEET-PG / INI-CET question bank. You are NOT writing questions.
Use web search. List the COUNT most exam-relevant concepts in this TOPIC that are not in ALREADY IN OUR BANK, and research each one.

Return one JSON object per line (JSONL), one line per concept, and nothing else. No markdown, no code fences, no commentary.
Each line must have exactly these fields:

{"file": "<FILE>",
 "subject": "<SUBJECT>",
 "topic": "<TOPIC>",
 "concept": "short name of the concept",
 "why_tested": "one sentence: why NEET-PG asks about this",
 "facts": [{"claim": "one testable fact, in your own words", "source_url": "https://...", "source_title": "..."}],
 "clinical_angle": "a typical patient presentation or exam scenario this concept appears in (a description, not a question)",
 "numbers": ["exam-relevant values, doses, cut-offs or classifications, if any"],
 "traps": ["a mix-up students commonly make, and what is actually true"]}

Rules:
1. 5 to 8 facts per concept. Each fact is one clear, checkable statement.
2. Every source_url must be a page you actually opened in this chat. Never invent or guess a URL. If you cannot find a source for a fact, leave that fact out.
3. Source order of preference: Indian government guidelines (MoHFW, NHM, ICMR, NTEP, UIP, NBEMS, NMC), WHO, open-access journal articles (PubMed Central), open textbooks (OpenStax, LibreTexts), professional society guidelines, Wikipedia only as a last resort.
4. Never use or paraphrase content from coaching apps or question banks (Marrow, PrepLadder, DAMS, Cerebellum, eGurukul and similar), past-paper recall collections, Telegram, PDF compilations, or quiz sites. Facts only, written in your own words.
5. For India-specific law and programmes, use the current version (for example BNS, BNSS and BSA replaced IPC, CrPC and the Evidence Act on 1 July 2024).
6. No duplicate concepts within this answer.
7. Output only the JSONL lines.
```
