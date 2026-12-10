# usage: python3 -I prep3.py W01 -> W01/pass3/in-NN.jsonl (cards for NEW concepts only)
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B = sys.argv[1]; D = bd(B); P3 = os.path.join(D, 'pass3'); os.makedirs(P3, exist_ok=True)
conv = {r['id']: r for r in jl(os.path.join(D, 'converted.jsonl'))}
p1 = {r['id']: r for r in jl(os.path.join(D, 'pass1', 'good.jsonl'))}
# cards only where they will be used: new concepts with >= 3 questions that are not low-yield or held
def useful(i): return p1.get(i, {}).get('yield') in ('high', 'medium') and not any(f.startswith('held_') for f in conv[i]['flags'])
new = sorted([c for c in json.load(open(os.path.join(D, 'new-concepts.json'))) if sum(useful(i) for i in c['questionIds']) >= 3], key=lambda c: (c['subject'], c['title']))
def good(q): return not any(f in q['flags'] for f in ('held_clinical', 'held_editorial', 'key_doubtful'))
batches = []; cur = []; n = 0
for c in new:
    qs = [conv[i] for i in c['questionIds']]; qs = [q for q in qs if good(q)] + [q for q in qs if not good(q)]
    item = {"conceptId": c['conceptId'], "subject": c['subject'], "title": c['title'],
            "questions": [{"id": q['id'], "stem": q['stem'], "options": [("* " if i == q['answerIndex'] else "  ") + o['text'] + " — " + o['rationale'] for i, o in enumerate(q['options'])]} for q in qs[:6]]}
    cur.append(item); n += len(item['questions'])
    if n >= 250: batches.append(cur); cur = []; n = 0
if cur: batches.append(cur)
for i, b in enumerate(batches, 1): wjl(os.path.join(P3, f'in-{i:02d}.jsonl'), b)
print(len(new), 'new concepts in', len(batches), 'batches')
