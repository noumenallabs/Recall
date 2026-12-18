"""Tag reworded MedMCQA questions with an existing Recall concept when a text match is clear.

Standard library only. Run from the repository root:  python3 data/content/medmcqa/build/concept-match.py

For each train question, BM25 over the concepts of the same subject (title x3, aliases x2, card core x1)
scores the stem and the keyed option (x2 each) plus the keyed option's explanation. The top concept is
taken when its score is at least MIN_SCORE and beats the runner-up by MIN_MARGIN. A hand check of 36
matches at these settings found about 95% right. Below that, any conceptId the rewrite set is kept.
Each tagged question records provenance.conceptMatch. Re-running gives the same result.
"""
import collections, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concept_index import build_index, rank, load_concepts, read_rows, write_rows, bank_files
MIN_SCORE, MIN_MARGIN = 40.0, 10.0
index = build_index(load_concepts())

def best(r):
    top = rank(index, r, 2)
    if not top: return None, 0.0, 0.0
    margin = top[0][1] - (top[1][1] if len(top) > 1 else 0.0)
    return top[0][0], round(top[0][1], 2), round(margin, 2)

counts = collections.Counter()
for path in bank_files():
    rows = read_rows(path)
    for r in rows:
        if r['provenance']['split'] != 'train': continue
        cid, score, margin = best(r)
        prov = {k: v for k, v in r['provenance'].items() if k != 'conceptMatch'}
        if cid and score >= MIN_SCORE and margin >= MIN_MARGIN:
            prev = r.get('conceptId')
            if prev and prev != cid: counts['rewrite tag replaced'] += 1
            r['conceptId'] = cid
            prov['conceptMatch'] = {'method': 'text-match-v1', 'score': score, 'margin': margin}
            counts['text match'] += 1
        elif r.get('conceptId'):
            prov['conceptMatch'] = r['provenance'].get('conceptMatch') or {'method': 'rewrite-agent'}
            counts['tag kept (rewrite or concept decision)'] += 1
        else:
            counts['untagged'] += 1
        r['provenance'] = prov
        if r.get('conceptId'): r['flags'] = [f for f in r['flags'] if f != 'concept_unmapped']
    write_rows(path, rows)
print(dict(counts))
