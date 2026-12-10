# usage: python3 -I prep2.py W01 -> W01/pass2/in-<CODE>.json (new concept proposals per subject + existing concepts)
import sys, os, glob, collections, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B = sys.argv[1]; P2 = os.path.join(bd(B), 'pass2'); os.makedirs(P2, exist_ok=True)
conv = {r['id']: r for r in jl(os.path.join(bd(B), 'converted.jsonl'))}
p1 = [r for f in sorted(glob.glob(os.path.join(bd(B), 'pass1', 'out-*.jsonl'))) for r in jl(f)]
by = collections.defaultdict(lambda: collections.defaultdict(list))
for r in p1:
    if r['isNew']: by[r['subject']][r['concept']].append(r)
C = base_concepts()
for s, cs in by.items():
    out = {"subject": s, "code": CODES[s], "proposed": [], "existing": [f"{c['conceptId']} | {c['title']}" for c in C if c['subject'] == s and c.get('provenance', {}).get('batch') != B]}
    for c, rs in sorted(cs.items(), key=lambda x: -len(x[1])):
        al = collections.Counter(a for r in rs for a in r.get('aliases', []))
        out['proposed'].append({"concept": c, "count": len(rs), "aliases": [a for a, _ in al.most_common(6)], "sampleTopics": [conv[r['id']]['provenance']['originalTitle'] for r in rs[:3]]})
    json.dump(out, open(os.path.join(P2, f'in-{CODES[s]}.json'), 'w'), ensure_ascii=False, indent=0)
    print(s, len(cs), 'new proposals,', sum(len(v) for v in cs.values()), 'questions;', len(out['existing']), 'existing concepts')
print('reused existing:', sum(1 for r in p1 if not r['isNew']), 'of', len(p1))
