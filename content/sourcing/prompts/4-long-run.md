# Long-run tasks: one ChatGPT run does 4 jobs

Use these when you want ChatGPT to work for a long stretch on its own instead of one job per chat.
Each task in `batches/` is already filled in: the subject, the jobs, the concepts we already have (including what you have sent back), the field list, the source rules, and how to check its own work. Nothing to edit.

## What changed from prompts 1 to 3

|                        | Prompts 1 to 3                         | Long-run tasks                                                                                                                                      |
| ---------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Work per run           | 1 job (15 concepts)                    | 4 jobs (up to 60 concepts or 40 images)                                                                                                             |
| Filling in             | You copy FILE, TOPIC and the bank list | Already filled in                                                                                                                                   |
| Facts                  | claim, link, title                     | also a short exact quote and the source type, so each fact can be checked against its page                                                          |
| Extra fields           | none                                   | subtopic, yield, confused_with (feeds the "pairs you mix up" drill), recent_change, image_idea; images also get modality, differentials and quality |
| Self-check             | none                                   | ChatGPT plans, researches, checks each job, then the whole batch                                                                                    |
| Output                 | lines pasted in chat                   | one downloadable `.jsonl` file plus a summary table                                                                                                 |
| If it runs out of room | lost lines                             | stops at a job boundary; reply `continue` for a part 2 file                                                                                         |

## How to run one

1. Open `batches/index.csv` and take the next `todo` batch, for example `B001-RAD-R`.
2. Open `batches/B001-RAD-R.md` and copy everything inside the box.
3. In ChatGPT, choose **Agent mode** (best: it browses for a long time and returns a file). If you don't have it, use a normal chat with **web search on**; it will do fewer jobs per answer and you reply `continue`.
   Do not use Deep research for this: it writes a report, not the file we need.
4. Paste and send. A batch usually takes 20 to 60 minutes in agent mode. Leave it running.
5. Download the file it returns and keep its name (`B001-RAD-R.jsonl`, and `B001-RAD-R-part2.jsonl` if it stopped and you said `continue`).
6. Send the file or files to Claude. You can send several batches at once.

## The 110 batches

| Type            | Batches | What each does                              | Questions each, about |
| --------------- | ------- | ------------------------------------------- | --------------------- |
| Research (`-R`) | 45      | up to 4 topics, 15 new concepts each        | up to 168             |
| Deepen (`-D`)   | 26      | up to 40 concepts we already have, in depth | up to 112             |
| Images (`-I`)   | 39      | up to 4 topics, 10 licensed images each     | up to 28              |

They are ordered subject by subject, research before deepen before images, so a subject's new concepts exist before its deeper and image work.
At 2 batches a day the whole 10,000 takes about 8 weeks.

## Tips

- Run one batch per chat. Don't reuse a chat for a second batch: old pages in the chat make it repeat concepts.
- If ChatGPT asks a question mid-run, answer "Use your judgement and carry on."
- If it returns fewer lines than asked, send what it gave; the checker reports the gap and the next rebuild of the batches asks for the rest.
- After you send files, Claude rebuilds `batches/` so later batches skip everything already received.
