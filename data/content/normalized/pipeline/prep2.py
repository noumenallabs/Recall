# merges pass1 outputs -> per-subject pass2 inputs
import json,glob,collections,re,os
R='/home/user/Recall/data/content/expansion'
CODES={"Anatomy":"ANA","Physiology":"PHY","Biochemistry":"BIO","Pathology":"PAT","Microbiology":"MIC","Pharmacology":"PHA","Forensic Medicine":"FMT","Community Medicine":"COM","ENT":"ENT","Ophthalmology":"OPH","Medicine":"MED","Surgery":"SUR","Obstetrics & Gynaecology":"OBG","Pediatrics":"PED","Orthopaedics":"ORT","Dermatology":"DER","Psychiatry":"PSY","Anaesthesia":"ANE","Radiology":"RAD"}
title={};unit={}
for f in glob.glob(R+'/*.json'):
    if 'seed' in f: continue
    d=json.load(open(f))
    for q in d.get('questions',[]): title[q['id']]=q.get('title',''); unit[q['id']]=q.get('unitId')
legacy={}
for f in glob.glob(R+'/*.json'):
    if 'seed' in f: continue
    for c in json.load(open(f)).get('concepts',[]): legacy[c['unitId']]=c
recs=[]
for f in sorted(glob.glob('pass1/out-*.jsonl')):
    recs+= [json.loads(l) for l in open(f) if l.strip()]
print('pass1 records',len(recs))
by=collections.defaultdict(lambda: collections.defaultdict(list))
legsub=collections.defaultdict(collections.Counter)
for r in recs:
    by[r['subject']][r['concept']].append(r)
    u=unit.get(r['id'])
    if u in legacy: legsub[u][r['subject']]+=1
os.makedirs('pass2',exist_ok=True)
for s,cs in by.items():
    out={"subject":s,"code":CODES[s],"proposed":[],"legacy":[]}
    for c,rs in sorted(cs.items(),key=lambda x:-len(x[1])):
        al=collections.Counter(a for r in rs for a in r['aliases'])
        out["proposed"].append({"concept":c,"count":len(rs),"aliases":[a for a,_ in al.most_common(6)],"sampleTitles":[title[r['id']] for r in rs[:3]]})
    for u,cnt in legsub.items():
        if cnt.most_common(1)[0][0]==s:
            L=legacy[u]; out["legacy"].append({"legacyUnitId":u,"title":L['title'],"trap":L['reviewTrap'][:200]})
    json.dump(out,open(f'pass2/in-{CODES[s]}.json','w'),ensure_ascii=False,indent=0)
    print(s,len(cs),'proposed concepts,',sum(len(v) for v in cs.values()),'qs,',len(out['legacy']),'legacy')
