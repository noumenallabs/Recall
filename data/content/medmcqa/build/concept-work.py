"""Write the work files for concept tagging: the reworded train questions that still have no Recall concept.

Standard library only. Run from the repository root:  python3 data/content/medmcqa/build/concept-work.py

Writes data/content/medmcqa/concepts/work/ (ignored by git, rebuilt on every run):
  <subject>/batch-NNN.jsonl     BATCH questions each: id, subject, stem, options, answer, why (the keyed
                                option's explanation) and candidates, the CANDIDATES closest existing
                                concepts of that subject by text match (BM25), best first
  <subject>/existing-concepts.tsv  every existing concept of the subject: conceptId, title, aliases
Questions already decided in data/content/medmcqa/concepts/decisions/ are left out, so a re-run lists only
what is still open. The same bank always gives the same files.
"""
import collections, os, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concept_index import ROOT, build_index, rank, load_concepts, read_rows, write_rows, bank_files, needs_concept

BATCH, CANDIDATES = 200, 8
OUT = os.path.join(ROOT, 'data/content/medmcqa/concepts')
WORK = os.path.join(OUT, 'work')
LETTERS = 'ABCDEFGH'

def decided_ids():
    ids = set()
    folder = os.path.join(OUT, 'decisions')
    if os.path.isdir(folder):
        for name in sorted(os.listdir(folder)):
            if name.endswith('.jsonl'): ids.update(d['id'] for d in read_rows(os.path.join(folder, name)))
    return ids

def main():
    concepts = load_concepts()
    by_id = {c['conceptId']: c for c in concepts}
    titles = {c['conceptId']: c['title'] for c in concepts}
    index = build_index(concepts)
    done = decided_ids()
    shutil.rmtree(WORK, ignore_errors=True)
    os.makedirs(WORK)
    totals = collections.Counter()
    for path in bank_files():
        slug = os.path.basename(path)[:-6]
        rows = sorted((r for r in read_rows(path) if needs_concept(r, by_id) and r['id'] not in done), key=lambda r: r['id'])
        if not rows: continue
        subject = rows[0]['subject']
        folder = os.path.join(WORK, slug)
        os.makedirs(folder)
        with open(os.path.join(folder, 'existing-concepts.tsv'), 'w', encoding='utf-8', newline='\n') as f:
            f.write('conceptId\ttitle\taliases\n')
            for c in sorted((c for c in concepts if c['subject'] == subject), key=lambda c: c['conceptId']):
                f.write(f"{c['conceptId']}\t{c['title']}\t{'; '.join(c.get('aliases') or [])}\n")
        items = []
        for r in rows:
            key = r['options'][r['answerIndex']]
            items.append({
                'id': r['id'], 'subject': subject, 'stem': r['stem'],
                'options': [f"{LETTERS[i]}. {o['text']}" for i, o in enumerate(r['options'])],
                'answer': f"{LETTERS[r['answerIndex']]}. {key['text']}",
                'why': key.get('rationale') or '',
                'candidates': [{'conceptId': cid, 'title': titles[cid]} for cid, _ in rank(index, r, CANDIDATES)],
            })
        for i in range(0, len(items), BATCH):
            write_rows(os.path.join(folder, f'batch-{i // BATCH + 1:03d}.jsonl'), items[i:i + BATCH])
        totals[slug] = len(items)
    with open(os.path.join(WORK, 'README.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('Rebuilt by data/content/medmcqa/build/concept-work.py. Do not edit or commit.\n\n')
        for slug, n in sorted(totals.items()): f.write(f'{slug}\t{n}\n')
        f.write(f'total\t{sum(totals.values())}\n')
    print(f'open questions: {sum(totals.values())} in {len(totals)} subjects; work files in {os.path.relpath(WORK, ROOT)}')

if __name__ == '__main__':
    main()
