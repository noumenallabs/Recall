# combine pass1 + pass2 -> concepts.json (spine) + qmap.json (question -> conceptId) + report
import json,glob,re,collections,os
CODES={"Anatomy":"ANA","Physiology":"PHY","Biochemistry":"BIO","Pathology":"PAT","Microbiology":"MIC","Pharmacology":"PHA","Forensic Medicine":"FMT","Community Medicine":"COM","ENT":"ENT","Ophthalmology":"OPH","Medicine":"MED","Surgery":"SUR","Obstetrics & Gynaecology":"OBG","Pediatrics":"PED","Orthopaedics":"ORT","Dermatology":"DER","Psychiatry":"PSY","Anaesthesia":"ANE","Radiology":"RAD"}
SUBJ={v:k for k,v in CODES.items()}
p1=[json.loads(l) for f in sorted(glob.glob('pass1/out-*.jsonl')) for l in open(f) if l.strip()]
norm=lambda t: re.sub(r'\s*\([^)]*\)','',t.lower()).replace('ae','e').replace('oe','e').strip(' -')
concepts={}; byprop={}; legacy=collections.defaultdict(set); moves=[]
for f in sorted(glob.glob('pass2/out-*.json')):
    o=json.load(open(f)); code=os.path.basename(f)[4:-5].split('-')[0]; subj=SUBJ[code]
    for c in o['concepts']:
        cid=c['conceptId']
        if cid in concepts: cid=cid+'-2'
        concepts[cid]=dict(conceptId=cid,subject=subj,title=c['title'],aliases=list(c['aliases']),questionIds=[])
        for m in c['mergedFrom']: byprop[(subj,m)]=cid
    for l in o.get('legacyMap',[]): legacy[l['legacyUnitId']].update(l['conceptIds'])
    for w in o.get('wrongSubject',[]): moves.append((subj,w['concept'],w['subject']))
# resolve moves: attach to same-normalised-title concept in target subject, else create
titleidx={(c['subject'],norm(c['title'])):cid for cid,c in concepts.items()}
for frm,prop,to in moves:
    cid=titleidx.get((to,norm(prop)))
    if not cid:
        slug=re.sub(r'[^a-z0-9]+','-',norm(prop)).strip('-')[:40]
        cid=f'{CODES[to]}-{slug}'
        if cid not in concepts:
            al=[a for r in p1 if r['subject']==frm and r['concept']==prop for a in r['aliases']][:5]
            concepts[cid]=dict(conceptId=cid,subject=to,title=prop[:40],aliases=sorted(set(al))[:5] or [norm(prop)[:25]],questionIds=[])
        titleidx[(to,norm(prop))]=cid
    byprop[(frm,prop)]=cid
qmap={}; miss=[]
for r in p1:
    cid=byprop.get((r['subject'],r['concept']))
    if not cid: miss.append(r['id']); continue
    qmap[r['id']]=cid; concepts[cid]['questionIds'].append(r['id'])
# cross-subject duplicate titles -> merge into the one with most questions
groups=collections.defaultdict(list)
for cid,c in concepts.items(): groups[norm(c['title'])].append(cid)
merged=0; redirect={}
for t,ids in groups.items():
    if len(ids)<2: continue
    ids.sort(key=lambda i:-len(concepts[i]['questionIds'])); keep=ids[0]
    for i in ids[1:]:
        concepts[keep]['questionIds']+=concepts[i]['questionIds']
        concepts[keep]['aliases']=list(dict.fromkeys(concepts[keep]['aliases']+concepts[i]['aliases']))[:6]
        for q in concepts[i]['questionIds']: qmap[q]=keep
        redirect[i]=keep; del concepts[i]; merged+=1
# legacy map derived from data: legacy unit -> concepts its own questions landed in (agent maps used only as fallback)
unit={}
for f in glob.glob('/home/user/Recall/data/content/expansion/*.json'):
    if 'seed' in f: continue
    for q in json.load(open(f)).get('questions',[]): unit[q['id']]=q.get('unitId')
derived=collections.defaultdict(set)
for q,cid in qmap.items(): derived[unit.get(q)].add(cid)
for u in list(legacy):
    legacy[u]=derived.get(u) or {redirect.get(x,x) for x in legacy[u] if redirect.get(x,x) in concepts}
concepts={k:v for k,v in concepts.items() if v['questionIds'] or any(k in s for s in legacy.values())}
json.dump(list(concepts.values()),open('concepts.json','w'),ensure_ascii=False,indent=1)
json.dump(qmap,open('qmap.json','w'))
json.dump({k:sorted(v) for k,v in legacy.items()},open('legacymap.json','w'),indent=1)
n=[len(c['questionIds']) for c in concepts.values()]
print('questions mapped',len(qmap),'unmapped',len(miss),miss[:5])
print('concepts',len(concepts),'cross-subject merges',merged,'subject moves',len(moves))
for k in (1,2,3,4,5,8): print(f' concepts with >={k} qs:',sum(x>=k for x in n), ' covering qs:',sum(x for x in n if x>=k))
print('by subject:',collections.Counter(c['subject'] for c in concepts.values()).most_common())
