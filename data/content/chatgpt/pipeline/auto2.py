# usage: python3 -I auto2.py W03 -> pass 2 without an agent, for recall-bank/2 batches whose writer already
# linked existing concepts by id. Each proposed concept becomes a new concept unless its normalised title
# matches an existing concept's title (then toExisting); proposals with the same normalised title merge.
import sys, os, glob, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B = sys.argv[1]; P2 = os.path.join(bd(B), 'pass2')
def norm(t): return re.sub(r'[^a-z0-9]+', ' ', re.sub(r'\(.*?\)', '', t.lower())).strip()
def slug(t): return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', re.sub(r'\(.*?\)', '', t.lower()))).strip('-')[:48].strip('-')
for f in sorted(glob.glob(os.path.join(P2, 'in-*.json'))):
    d = json.load(open(f)); code = d['code']
    ex = {}; ids = set()
    for line in d['existing']:
        cid, title = line.split(' | ', 1); ids.add(cid); ex.setdefault(norm(title), cid)
    groups = {}; to_existing = []
    for p in d['proposed']:
        n = norm(p['concept'])
        if n in ex: to_existing.append({"concept": p['concept'], "conceptId": ex[n]}); continue
        groups.setdefault(n, []).append(p)
    concepts = []
    for n, ps in groups.items():
        title = ps[0]['concept'][:40].strip()
        base = f"{code}-{slug(title) or 'concept'}"; cid = base; k = 2
        while cid in ids: cid = f"{base}-{k}"; k += 1
        ids.add(cid)
        al = []
        for p in ps:
            for a in p.get('aliases') or []:
                a = a.lower().strip()[:25].strip()
                if a and a not in al: al.append(a)
        for a in (re.sub(r'\s*\(.*', '', title).lower()[:25], title.lower()[:25]):
            if len(al) >= 2: break
            if a not in al: al.append(a)
        concepts.append({"conceptId": cid, "title": title, "aliases": al[:6], "mergedFrom": [p['concept'] for p in ps]})
    out = {"subject": d['subject'], "concepts": concepts, "toExisting": to_existing, "wrongSubject": []}
    json.dump(out, open(f.replace('in-', 'out-'), 'w'), ensure_ascii=False, indent=1)
    print(d['subject'], len(concepts), 'new,', len(to_existing), 'to existing')
