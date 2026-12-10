# Prompt 2: Deepen concepts we already have

Use for work-list rows with prompt `2-deepen`. Run in ChatGPT with **web search on**. The work list gives up to 10 concepts per file (separated by `|`).

Copy everything below the line and fill in the top lines from the work list.

---

```text
FILE: RAD-D011
SUBJECT: Radiology
CONCEPTS:
- Subdural haematoma
- Epidural haematoma
<one concept per line, from the work list>

You are writing research notes for an original NEET-PG / INI-CET question bank. You are NOT writing questions.
Our bank already covers the basics of each concept above. Go deeper: the details, comparisons, exceptions, clinical scenarios and numbers that NEET-PG uses to make harder questions.
Use web search.

Return one JSON object per line (JSONL), one line per concept, and nothing else. No markdown, no code fences, no commentary.
Each line must have exactly these fields:

{"file": "<FILE>",
 "subject": "<SUBJECT>",
 "concept": "the concept name exactly as given above",
 "facts": [{"claim": "one testable fact beyond the basics, in your own words", "source_url": "https://...", "source_title": "..."}],
 "scenarios": ["a clinical or exam scenario where this concept decides the answer (a description, not a question)"],
 "comparisons": ["how this differs from the condition, drug or sign it is most often confused with"],
 "numbers": ["exam-relevant values, doses, cut-offs or classifications, if any"],
 "traps": ["a mix-up students commonly make, and what is actually true"]}

Rules:
1. 6 to 10 facts per concept, and 2 to 4 scenarios.
2. Every source_url must be a page you actually opened in this chat. Never invent or guess a URL. If you cannot find a source for a fact, leave that fact out.
3. Source order of preference: Indian government guidelines (MoHFW, NHM, ICMR, NTEP, UIP, NBEMS, NMC), WHO, open-access journal articles (PubMed Central), open textbooks (OpenStax, LibreTexts), professional society guidelines, Wikipedia only as a last resort.
4. Never use or paraphrase content from coaching apps or question banks (Marrow, PrepLadder, DAMS, Cerebellum, eGurukul and similar), past-paper recall collections, Telegram, PDF compilations, or quiz sites. Facts only, written in your own words.
5. For India-specific law and programmes, use the current version (for example BNS, BNSS and BSA replaced IPC, CrPC and the Evidence Act on 1 July 2024).
6. Output only the JSONL lines.
```
