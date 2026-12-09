import json,glob,os
R='/home/user/Recall/data/content/expansion'
files=[f for f in sorted(glob.glob(R+'/*.json')) if not f.endswith('seed-manifest.json')]
items=[]
for f in files:
    for q in json.load(open(f)).get('questions',[]):
        items.append({"id":q['id'],"file":os.path.basename(f),"title":q.get('title',''),"stem":q['stem'],
          "options":[o['text'] for o in q['options']],"key":"ABCD"[q['answerIndex']]})
B=200; n=0
for i in range(0,len(items),B):
    n+=1
    with open(f'pass1/in-{n:02d}.jsonl','w') as w:
        for it in items[i:i+B]: w.write(json.dumps(it,ensure_ascii=False)+'\n')
print(len(items),'items in',n,'batches')
