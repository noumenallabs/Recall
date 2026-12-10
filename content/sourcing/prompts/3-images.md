# Prompt 3: Find licensed images

Use for work-list rows with prompt `3-images`. Run in ChatGPT with **web search on**.

Copy everything below the line and fill in the top lines from the work list.

---

```text
FILE: RAD-I041
SUBJECT: Radiology
TOPIC: Chest X-ray signs
COUNT: 10

Find COUNT images that a NEET-PG image-based question in this TOPIC could use: X-rays, CT/MRI, clinical photographs, fundus photos, histology or gross specimens, ECGs, instruments, or diagrams.

Allowed sources ONLY:
- Wikimedia Commons (commons.wikimedia.org), with a licence of CC0, Public domain, CC BY or CC BY-SA.
- Figures from open-access journal articles whose article licence is CC BY (check the licence line of the article; CC BY-NC or CC BY-ND is NOT allowed).

Not allowed: Radiopaedia, DermNet, eyerounds, Google Images, coaching sites, textbooks, Pinterest, any image whose licence is NC (non-commercial) or ND (no derivatives), or any image with a patient's face or identity visible unless the source states consent.

Return one JSON object per line (JSONL), one line per image, and nothing else. No markdown, no code fences, no commentary.
Each line must have exactly these fields:

{"file": "<FILE>",
 "subject": "<SUBJECT>",
 "topic": "<TOPIC>",
 "concept": "the concept or diagnosis the image shows",
 "source_page": "the page that shows the image and its licence (Commons file page or the article page)",
 "image_url": "direct link to the image file if you have it, else the same as source_page",
 "license": "exact licence, e.g. CC BY-SA 4.0",
 "author": "author or creator as credited on the source page",
 "what_it_shows": "plain description of the image",
 "key_findings": ["the visible features a student must recognise"],
 "diagnosis": "what the image demonstrates"}

Rules:
1. Every link must be a page you actually opened in this chat. Never invent a URL.
2. Copy the licence and author exactly as the source page states them. If the page shows no licence, skip that image.
3. No duplicate images within this answer.
4. Output only the JSONL lines.
```
