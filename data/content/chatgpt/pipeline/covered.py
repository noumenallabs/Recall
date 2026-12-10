# usage: python3 -I covered.py -> content/sourcing/covered/<subject>.txt (paste into prompt 5 as COVERED)
import sys, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
OUT = os.path.join(HERE, '../../../../content/sourcing/covered'); os.makedirs(OUT, exist_ok=True)
C = base_concepts()
for s in CODES:
    cs = sorted([c for c in C if c['subject'] == s], key=lambda c: c['title'].lower())
    with open(os.path.join(OUT, re.sub(r'[^a-z]+', '-', s.lower()).strip('-') + '.txt'), 'w') as w:
        w.write(f"# {s}: {len(cs)} concepts already in Recall (id | title | questions)\n")
        for c in cs: w.write(f"{c['conceptId']} | {c['title']} | {c['questionCount']}\n")
print('wrote', len(CODES), 'files to', os.path.normpath(OUT))
