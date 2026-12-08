import json,glob,sys,collections
sys.path.insert(0,'.')
from ions import fix
R='/home/user/Recall/data/content/expansion'
Q={};L={}
for f in glob.glob(R+'/*.json'):
    if 'seed' in f: continue
    d=json.load(open(f))
    for q in d.get('questions',[]): Q[q['id']]=q
    for c in d.get('concepts',[]): L[c['unitId']]=c
C=json.load(open('concepts.json')); lm=json.load(open('legacymap.json'))
leg=collections.defaultdict(list)
for u,cids in lm.items():
    for cid in cids: leg[cid].append(u)
C.sort(key=lambda c:(c['subject'],c['title']))
batches=[];cur=[];n=0
for c in C:
    item={"conceptId":c['conceptId'],"subject":c['subject'],"title":c['title'],
      "legacy":[{"id":L[u]['id'],"note":fix(L[u]['note']),"trap":fix(L[u]['reviewTrap'])} for u in leg[c['conceptId']] if u in L],
      "questions":[{"id":q,"stem":fix(Q[q]['stem']),"options":[("* " if i==Q[q]['answerIndex'] else "  ")+fix(o['text'])+" — "+fix(o.get('rationale','')) for i,o in enumerate(Q[q]['options'])]} for q in c['questionIds'][:6]]}
    cur.append(item); n+=len(item['questions'])+2*len(item['legacy'])
    if n>=220: batches.append(cur);cur=[];n=0
if cur: batches.append(cur)
for i,b in enumerate(batches,1):
    with open(f'pass3/in-{i:02d}.jsonl','w') as w:
        for it in b: w.write(json.dumps(it,ensure_ascii=False)+'\n')
print(len(C),'concepts in',len(batches),'batches')
