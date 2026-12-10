# usage: python3 -I prep1.py W01  -> W01/pass1/in-<CODE>-NN.jsonl + W01/pass1/concepts-<CODE>.txt
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B = sys.argv[1]; P = os.path.join(bd(B), 'pass1'); os.makedirs(P, exist_ok=True)
rows = [r for r in jl(os.path.join(bd(B), 'converted.jsonl')) if 'duplicate' not in r['flags']]
C = base_concepts()
for s, code in CODES.items():
    cs = sorted([c for c in C if c['subject'] == s and c.get('provenance', {}).get('batch') != B], key=lambda c: c['conceptId'])
    with open(os.path.join(P, f'concepts-{code}.txt'), 'w') as w:
        for c in cs: w.write(f"{c['conceptId']} | {c['title']} | {', '.join(c['aliases'])}\n")
by = collections.defaultdict(list)
for r in rows: by[r['subject']].append(r)
n = 0
for s, rs in by.items():
    for i in range(0, len(rs), 200):
        n += 1; part = i // 200 + 1
        wjl(os.path.join(P, f'in-{CODES[s]}-{part:02d}.jsonl'), [{"id": r['id'], "subject": s, "topic": r['provenance']['originalTitle'], "stem": r['stem'],
            "options": [("* " if j == r['answerIndex'] else "  ") + o['text'] for j, o in enumerate(r['options'])]} for r in rs[i:i + 200]])
print(len(rows), 'questions in', n, 'batches')
