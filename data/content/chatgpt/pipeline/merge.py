# usage: python3 -I merge.py W01 -> W01/qmap.json (question -> conceptId) + W01/new-concepts.json
import sys, os, glob, json, re, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B = sys.argv[1]; D = bd(B)
p1 = [r for f in sorted(glob.glob(os.path.join(D, 'pass1', 'out-*.jsonl'))) for r in jl(f)]
C = {c['conceptId']: c for c in base_concepts() if c.get('provenance', {}).get('batch') != B}
new = {}; byprop = {}; moves = []
for f in sorted(glob.glob(os.path.join(D, 'pass2', 'out-*.json'))):
    o = json.load(open(f)); s = SUBJ[os.path.basename(f)[4:7]]
    for k in o['concepts']:
        new[k['conceptId']] = {"conceptId": k['conceptId'], "subject": s, "title": k['title'], "aliases": k['aliases'], "questionIds": []}
        for m in k['mergedFrom']: byprop[(s, m)] = k['conceptId']
    for x in o.get('toExisting', []): byprop[(s, x['concept'])] = x['conceptId']
    for w in o.get('wrongSubject', []): moves.append((s, w['concept'], w['subject']))
norm = lambda t: re.sub(r'\s*\([^)]*\)', '', t.lower()).strip()
tidx = {(c['subject'], norm(c['title'])): cid for cid, c in list(C.items()) + list(new.items())}
for frm, prop, to in moves:
    cid = tidx.get((to, norm(prop)))
    if not cid:
        cid = f"{CODES[to]}-{re.sub(r'[^a-z0-9]+', '-', norm(prop)).strip('-')[:60]}"
        if cid not in new and cid not in C:
            al = list(dict.fromkeys(a for r in p1 if r['subject'] == frm and r['concept'] == prop for a in r.get('aliases', [])))[:5]
            new[cid] = {"conceptId": cid, "subject": to, "title": prop[:40], "aliases": al or [norm(prop)[:25]], "questionIds": []}
        tidx[(to, norm(prop))] = cid
    byprop[(frm, prop)] = cid
qmap = {}; miss = []
for r in p1:
    cid = r['concept'] if not r['isNew'] else byprop.get((r['subject'], r['concept']))
    if not cid or (cid not in C and cid not in new): miss.append(r['id']); continue
    qmap[r['id']] = cid
    if cid in new: new[cid]['questionIds'].append(r['id'])
json.dump(qmap, open(os.path.join(D, 'qmap.json'), 'w'), indent=0)
json.dump(list(new.values()), open(os.path.join(D, 'new-concepts.json'), 'w'), ensure_ascii=False, indent=1)
n = collections.Counter(len(c['questionIds']) for c in new.values())
print('mapped', len(qmap), 'unmapped', len(miss), miss[:5]); print('new concepts', len(new), 'to existing', sum(1 for v in qmap.values() if v in C))
print('new concept sizes', sorted(n.items())[:12])
