# usage: python3 -I val1.py NN   (validates pass1/out-NN.jsonl against pass1/in-NN.jsonl)
import json,sys
n=sys.argv[1]
S={"Anatomy","Physiology","Biochemistry","Pathology","Microbiology","Pharmacology","Forensic Medicine","Community Medicine","ENT","Ophthalmology","Medicine","Surgery","Obstetrics & Gynaecology","Pediatrics","Orthopaedics","Dermatology","Psychiatry","Anaesthesia","Radiology"}
F={"key_doubtful","multi_key","negative_stem","aota","image_ref","title_mismatch","weak_distractor","outdated"}
ids=[json.loads(l)['id'] for l in open(f'pass1/in-{n}.jsonl')]
errs=[];out=[]
for i,l in enumerate(open(f'pass1/out-{n}.jsonl')):
    if not l.strip(): continue
    try: r=json.loads(l)
    except Exception as e: errs.append(f'line {i+1}: bad JSON {e}'); continue
    out.append(r); rid=r.get('id')
    if r.get('subject') not in S: errs.append(f'{rid}: bad subject {r.get("subject")!r}')
    c=r.get('concept','')
    if not c or len(c)>40: errs.append(f'{rid}: concept missing or >40 chars ({len(c)})')
    a=r.get('aliases')
    if not isinstance(a,list) or not 2<=len(a)<=5 or any((not isinstance(x,str)) or len(x)>25 or x!=x.lower() for x in a): errs.append(f'{rid}: aliases must be 2-5 lowercase strings <=25 chars')
    if r.get('kind') not in ('trap','recall'): errs.append(f'{rid}: kind must be trap|recall')
    fl=r.get('flags',None)
    if not isinstance(fl,list) or any(x not in F for x in fl): errs.append(f'{rid}: bad flags {fl}')
    nt=r.get('note','')
    if not isinstance(nt,str) or len(nt)>140: errs.append(f'{rid}: note >140')
    if isinstance(fl,list) and ({'key_doubtful','outdated'}&set(fl)) and not nt: errs.append(f'{rid}: flag needs note')
got=[r.get('id') for r in out]
if got!=ids:
    miss=[x for x in ids if x not in got]; extra=[x for x in got if x not in ids]
    errs.append(f'id list mismatch: {len(got)} records vs {len(ids)} inputs; missing {miss[:10]} extra {extra[:10]} (order must match)')
print('OK' if not errs else f'{len(errs)} ERRORS'); print('\n'.join(errs[:40]))
