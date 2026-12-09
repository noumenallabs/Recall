# assemble normalised bank -> /home/user/Recall/data/content/normalized/
import json,glob,os,re,sys,collections
sys.path.insert(0,'.')
from ions import fix
R='/home/user/Recall/data/content/expansion'; OUT='/home/user/Recall/data/content/normalized'
os.makedirs(OUT,exist_ok=True)
raw={};src={}
for f in sorted(glob.glob(R+'/*.json')):
    if 'seed' in f: continue
    for q in json.load(open(f)).get('questions',[]): raw[q['id']]=q; src[q['id']]=os.path.basename(f)
p1={json.loads(l)['id']:json.loads(l) for f in glob.glob('pass1/out-*.jsonl') for l in open(f) if l.strip()}
C=json.load(open('concepts.json')); qmap=json.load(open('qmap.json'))
cards={}
for f in glob.glob('pass3/out-*.jsonl'):
    for l in open(f):
        if l.strip(): o=json.loads(l); cards[o['conceptId']]=o

# same-subject synonym merges after pass 3 (reviewed by hand): drop -> keep
MERGE={"BIO-pellagra":"BIO-niacin","COM-hpv-vaccination":"COM-hpv-vaccine","MED-anti-gbm-disease":"MED-goodpasture",
"MED-cns-toxoplasmosis":"MED-cerebral-toxoplasmosis","MED-chagas":"MED-chagas-disease","MED-diabetic-nephropathy":"MED-diabetic-kidney-disease",
"MED-egpa-2":"MED-egpa","MED-hypercalcaemia-2":"MED-hypercalcaemia","MED-infective-endocarditis-prophylaxis":"MED-ie-prophylaxis",
"MED-iron-deficiency-anaemia-2":"MED-iron-deficiency-anaemia","MED-lambert-eaton-syndrome":"MED-lambert-eaton",
"MED-metastatic-spinal-cord-compression":"MED-malignant-spinal-cord-compression","MED-post-streptococcal-gn":"MED-post-infectious-gn",
"PED-infantile-spasms":"PED-west-syndrome","OBG-magnesium-sulfate-toxicity":"OBG-magnesium-sulfate","OBG-magnesium-toxicity":"OBG-magnesium-sulfate",
"MED-c-difficile-infection":"MED-clostridioides-difficile","RAD-nephrogenic-systemic-fibrosis":"RAD-gadolinium-contrast",
"PHA-warfarin-skin-necrosis":"PHA-warfarin","PHA-thionamide-induced-agranulocytosis":"PHA-antithyroid",
"PHA-anthracycline-cardiotoxicity":"PHA-cytotoxic-antibiotics","PHA-chemotherapy-toxicities-and-antidotes":"PHA-chemo-rescue"}
byid={c['conceptId']:c for c in C}
for d,k in MERGE.items():
    a,b=byid[d],byid[k]; assert a['subject']==b['subject'],(d,k)
    if len(a['questionIds'])>len(b['questionIds']) and d in cards: cards[k]=dict(cards[d],conceptId=k)
    b['questionIds']=b['questionIds']+a['questionIds']
    b['aliases']=list(dict.fromkeys(b['aliases']+a['aliases']))[:6]
    if d in cards and k in cards: cards[k]['misfiled']=cards[k].get('misfiled',[])+cards[d].get('misfiled',[])
    for q in a['questionIds']: qmap[q]=k
C=[c for c in C if c['conceptId'] not in MERGE]
NEG=re.compile(r'\b(EXCEPT|NOT|false|incorrect)\b'); AOTA=re.compile(r'all of the above|none of the above|both (a|b)\b|all of these|none of these',re.I)
IMG=re.compile(r'\b(image|shown below|picture|photograph|figure|depicted|given below)\b',re.I)
csub={c['conceptId']:c['subject'] for c in C}
qs=[];flagcount=collections.Counter()
for qid,q in raw.items():
    r=p1[qid]; cid=qmap[qid]
    flags=set(r['flags'])
    if NEG.search(q['stem']): flags.add('negative_stem')
    if any(AOTA.search(o['text']) for o in q['options']): flags.add('aota')
    if IMG.search(q['stem']): flags.add('image_ref')
    L=[len(o['text']) for o in q['options']]
    if L[q['answerIndex']]==max(L) and L.count(max(L))==1 and max(L)>1.3*sorted(L)[-2]: flags.add('longest_option_cue')
    if len(q['stem'])>300: flags.add('long_stem')
    for fl in flags: flagcount[fl]+=1
    qs.append({"id":qid,"conceptId":cid,"subject":csub[cid],"kind":r['kind'],"format":q.get('format'),"tier":q.get('tier'),
      "stem":fix(q['stem']),"options":[{"text":fix(o['text']),"rationale":fix(o.get('rationale',''))} for o in q['options']],
      "answerIndex":q['answerIndex'],"anchors":q.get('anchors',[]),"flags":sorted(flags),"flagNote":r.get('note',''),
      "provenance":{"sourceFile":src[qid],"originalSubject":q.get('subject'),"originalTitle":q.get('title'),"originalUnitId":q.get('unitId')}})
    assert len(q['options'])==4
qs.sort(key=lambda x:(x['subject'],x['conceptId'],x['id']))
outC=[]
for c in sorted(C,key=lambda c:(c['subject'],c['title'])):
    k=cards.get(c['conceptId'],{})
    outC.append({"conceptId":c['conceptId'],"subject":c['subject'],"title":c['title'],"aliases":c['aliases'],
      "card":{"core":k.get('core',''),"trap":k.get('trap',''),"sourceIds":k.get('sourceIds',[])},"possiblyMisfiled":k.get('misfiled',[]),
      "questionIds":sorted(c['questionIds']),"questionCount":len(c['questionIds']),
      "readyForStudy":False,"review":{"status":"ai-normalised","clinicianReviewedBy":None}})
json.dump(outC,open(f'{OUT}/concepts.json','w'),ensure_ascii=False,indent=1)
with open(f'{OUT}/questions.jsonl','w') as w:
    for q in qs: w.write(json.dumps(q,ensure_ascii=False)+'\n')
# reports
n=collections.Counter(c['questionCount'] for c in outC)
gaps=[(c['conceptId'],c['title'],c['questionCount']) for c in outC if c['questionCount']<5]
flagged=[q for q in qs if set(q['flags'])&{'key_doubtful','multi_key','outdated','image_ref','title_mismatch'}]
with open(f'{OUT}/REPORT.md','w') as w:
    w.write(f"# Normalised bank report\n\nQuestions: {len(qs)} · Concepts: {len(outC)} · Cards written: {sum(1 for c in outC if c['card']['core'])}\n\n")
    w.write("## Concept depth (UX needs ≥5: 3 practice + 2 retest)\n\n| Questions per concept | Concepts |\n|---|---|\n")
    for k in sorted(n): w.write(f"| {k} | {n[k]} |\n")
    w.write(f"\nConcepts with ≥5 questions: {sum(1 for c in outC if c['questionCount']>=5)}. Concepts needing new items to reach 5: {len(gaps)} (total items needed: {sum(5-g[2] for g in gaps)}).\n\n")
    w.write("## Subjects\n\n| Subject | Concepts | Questions |\n|---|---|---|\n")
    for s in sorted({c['subject'] for c in outC}): w.write(f"| {s} | {sum(1 for c in outC if c['subject']==s)} | {sum(1 for q in qs if q['subject']==s)} |\n")
    w.write("\n## Flags (for clinician review; nothing was changed)\n\n| Flag | Questions |\n|---|---|\n")
    for k,v in flagcount.most_common(): w.write(f"| {k} | {v} |\n")
    w.write("\n## Items needing a clinician before use\n\n| ID | Concept | Flags | Note |\n|---|---|---|---|\n")
    for q in flagged: w.write(f"| {q['id']} | {q['conceptId']} | {', '.join(f for f in q['flags'] if f in ('key_doubtful','multi_key','outdated','image_ref','title_mismatch'))} | {q['flagNote'].replace('|','/')} |\n")
mis=[(c['conceptId'],x) for c in outC for x in c['possiblyMisfiled']]
with open(f'{OUT}/REPORT.md','a') as w:
    w.write(f"\n## Possibly misfiled (agent-reported, {len(mis)})\n\n| Concept | Item |\n|---|---|\n")
    for a,b2 in mis: w.write(f"| {a} | {b2} |\n")
print('questions',len(qs),'concepts',len(outC),'cards',sum(1 for c in outC if c['card']['core']))
print(dict(flagcount.most_common()))
