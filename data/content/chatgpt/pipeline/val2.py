# usage: python3 -I val2.py W01 CODE
import sys, os, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B, code = sys.argv[1], sys.argv[2]; P2 = os.path.join(bd(B), 'pass2')
I = json.load(open(os.path.join(P2, f'in-{code}.json')))
try: O = json.load(open(os.path.join(P2, f'out-{code}.json')))
except Exception as e: print('ERRORS: bad JSON', e); sys.exit()
allids = {c['conceptId'] for c in base_concepts() if c.get('provenance', {}).get('batch') != B}
existing = {l.split(' | ')[0] for l in I['existing']}
prop = [p['concept'] for p in I['proposed']]; E = []; seen = {}; ids = set()
for k in O.get('concepts', []):
    cid = k.get('conceptId', '')
    if not re.fullmatch(code + r'-[a-z0-9]+(-[a-z0-9]+)*', cid) or len(cid) > 76: E.append(f'bad conceptId {cid!r}')
    if cid in ids: E.append(f'duplicate conceptId {cid}')
    if cid in allids: E.append(f'{cid} already exists: map those proposals in toExisting instead, or pick another id')
    ids.add(cid)
    t = k.get('title', '')
    if not t or len(t) > 40: E.append(f'{cid}: title missing or >40')
    a = k.get('aliases', [])
    if not isinstance(a, list) or not 2 <= len(a) <= 6 or any(len(x) > 25 or x != x.lower() for x in a): E.append(f'{cid}: aliases 2-6 lowercase <=25')
    for m in k.get('mergedFrom', []):
        if m in seen: E.append(f'{m!r} placed twice'); 
        seen[m] = cid
for x in O.get('toExisting', []):
    m = x.get('concept')
    if x.get('conceptId') not in existing: E.append(f'toExisting {m!r}: {x.get("conceptId")!r} is not an existing conceptId of this subject')
    if m in seen: E.append(f'{m!r} placed twice')
    seen[m] = x.get('conceptId')
for w in O.get('wrongSubject', []):
    m = w.get('concept')
    if w.get('subject') not in CODES or w.get('subject') == I['subject']: E.append(f'wrongSubject bad subject for {m!r}')
    if m in seen: E.append(f'{m!r} placed twice')
    seen[m] = 'moved'
miss = [p for p in prop if p not in seen]; extra = [m for m in seen if m not in prop]
if miss: E.append(f'{len(miss)} proposals not placed, e.g. {miss[:8]}')
if extra: E.append(f'{len(extra)} strings that are not proposals (must match exactly), e.g. {extra[:8]}')
print('OK' if not E else f'{len(E)} ERRORS'); print('\n'.join(E[:40]))
print(f"{len(O.get('concepts', []))} new concepts, {len(O.get('toExisting', []))} mapped to existing, from {len(prop)} proposals")
