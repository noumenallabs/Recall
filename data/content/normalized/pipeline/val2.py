# usage: python3 -I val2.py CODE
import json,sys,re
c=sys.argv[1]; pre=c.split('-')[0]; I=json.load(open(f'pass2/in-{c}.json')); 
try: O=json.load(open(f'pass2/out-{c}.json'))
except Exception as e: print('ERRORS: bad JSON',e); sys.exit()
E=[]
prop=[p['concept'] for p in I['proposed']]; leg=[l['legacyUnitId'] for l in I['legacy']]
ids=set(); seen={}
for k in O.get('concepts',[]):
    cid=k.get('conceptId','')
    if not re.fullmatch(pre+r'-[a-z0-9]+(-[a-z0-9]+)*',cid): E.append(f'bad conceptId {cid!r}')
    if cid in ids: E.append(f'duplicate conceptId {cid}')
    ids.add(cid)
    t=k.get('title','')
    if not t or len(t)>40: E.append(f'{cid}: title missing or >40')
    a=k.get('aliases',[])
    if not isinstance(a,list) or not 2<=len(a)<=6 or any(len(x)>25 or x!=x.lower() for x in a): E.append(f'{cid}: aliases 2-6 lowercase <=25')
    for m in k.get('mergedFrom',[]):
        if m in seen: E.append(f'{m!r} in two concepts ({seen[m]}, {cid})')
        seen[m]=cid
ws={w.get('concept'):w for w in O.get('wrongSubject',[])}
SUBJ={'Anatomy','Physiology','Biochemistry','Pathology','Microbiology','Pharmacology','Forensic Medicine','Community Medicine','ENT','Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology','Pediatrics','Orthopaedics','Dermatology','Psychiatry','Anaesthesia','Radiology'}
for w in ws.values():
    if w.get('concept') not in prop: E.append(f"wrongSubject concept not proposed: {w.get('concept')!r}")
    if w.get('subject') not in SUBJ or w.get('subject')==I['subject']: E.append(f"wrongSubject bad subject for {w.get('concept')!r}")
    if w.get('concept') in seen: E.append(f"{w.get('concept')!r} is both merged and wrongSubject")
miss=[p for p in prop if p not in seen and p not in ws]; extra=[m for m in seen if m not in prop]
if miss: E.append(f'{len(miss)} proposed concepts not in any mergedFrom, e.g. {miss[:8]}')
if extra: E.append(f'{len(extra)} mergedFrom strings that are not proposed concepts (must match exactly), e.g. {extra[:8]}')
lm={x.get('legacyUnitId'):x for x in O.get('legacyMap',[])}
for u in leg:
    if u not in lm: E.append(f'legacy {u} missing from legacyMap')
    elif not lm[u].get('conceptIds') or any(i not in ids for i in lm[u]['conceptIds']): E.append(f'legacy {u}: conceptIds must be existing ids')
print('OK' if not E else f'{len(E)} ERRORS'); print('\n'.join(E[:40]))
n=len(O.get('concepts',[])); print(f'{n} concepts from {len(prop)} proposed')
