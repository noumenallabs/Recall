"""Tag reworded MedMCQA questions with an existing Recall concept when a text match is clear.

Standard library only. Run from the repository root:  python3 data/content/medmcqa/build/concept-match.py

For each train question, BM25 over the concepts of the same subject (title x3, aliases x2, card core x1)
scores the stem and the keyed option (x2 each) plus the keyed option's explanation. The top concept is
taken when its score is at least MIN_SCORE and beats the runner-up by MIN_MARGIN. A hand check of 36
matches at these settings found about 95% right. Below that, any conceptId the rewrite set is kept.
Each tagged question records provenance.conceptMatch. Re-running gives the same result.
"""
import json, glob, math, re, collections, os
MIN_SCORE, MIN_MARGIN = 40.0, 10.0
ROOT = os.getcwd()
DATA = os.path.join(ROOT, 'data/content/medmcqa/reworded')
concepts = json.load(open(os.path.join(ROOT, 'data/content/normalized/concepts.json'), encoding='utf-8'))
STOP = set("""a an the of in on at to for from by with and or not no is are was were be been being which what who whom whose
this that these those it its as than then most least more less following all except true false correct incorrect statement
statements regarding about answer option options patient patients year old man woman male female child presents presented case
seen found usually commonly common often may can will would should one two three four type due cause causes caused associated
used use using include includes including also both other only into after before during between under over without within per
likely best""".split())

def toks(s):
    out = []
    for w in re.findall(r"[a-z][a-z0-9\-']+", (s or '').lower()):
        w = w.strip("-'")
        if len(w) < 3 or w in STOP: continue
        if w.endswith('ies') and len(w) > 5: w = w[:-3] + 'y'
        elif w.endswith('s') and not w.endswith('ss') and len(w) > 4: w = w[:-1]
        out.append(w)
    return out

index = {}
by_subject = collections.defaultdict(list)
for c in concepts:
    tf = collections.Counter()
    for w in toks(c['title']): tf[w] += 3
    for a in c.get('aliases') or []:
        for w in toks(a): tf[w] += 2
    for w in toks((c.get('card') or {}).get('core', '')): tf[w] += 1
    by_subject[c['subject']].append((c['conceptId'], tf))
for subject, docs in by_subject.items():
    n = len(docs); df = collections.Counter()
    for _, tf in docs: df.update(tf.keys())
    avg = sum(sum(tf.values()) for _, tf in docs) / n
    post = collections.defaultdict(list)
    for i, (_, tf) in enumerate(docs):
        length = sum(tf.values())
        for w, f in tf.items(): post[w].append((i, f * 2.2 / (f + 1.2 * (0.25 + 0.75 * length / avg))))
    idf = {w: math.log(1 + (n - k + 0.5) / (k + 0.5)) for w, k in df.items()}
    index[subject] = (docs, post, idf)

def best(r):
    docs, post, idf = index[r['subject']]
    key = r['options'][r['answerIndex']]
    q = collections.Counter(toks(r['stem']) * 2 + toks(key['text']) * 2 + toks(key.get('rationale') or ''))
    score = collections.defaultdict(float)
    for w, qf in q.items():
        for i, s in post.get(w, ()): score[i] += idf[w] * s * (1 + math.log(qf))
    top = sorted(score.items(), key=lambda x: (-x[1], docs[x[0]][0]))[:2]
    if not top: return None, 0.0, 0.0
    margin = top[0][1] - (top[1][1] if len(top) > 1 else 0.0)
    return docs[top[0][0]][0], round(top[0][1], 2), round(margin, 2)

counts = collections.Counter()
for path in sorted(glob.glob(os.path.join(DATA, '*.jsonl'))):
    rows = [json.loads(l) for l in open(path, encoding='utf-8') if l.strip()]
    for r in rows:
        if r['provenance']['split'] != 'train': continue
        cid, score, margin = best(r)
        prov = {k: v for k, v in r['provenance'].items() if k != 'conceptMatch'}
        if cid and score >= MIN_SCORE and margin >= MIN_MARGIN:
            prev = r.get('conceptId')
            if prev and prev != cid: counts['rewrite tag replaced'] += 1
            r['conceptId'] = cid
            prov['conceptMatch'] = {'method': 'text-match-v1', 'score': score, 'margin': margin}
            counts['text match'] += 1
        elif r.get('conceptId'):
            prov.setdefault('conceptMatch', {'method': 'rewrite-agent'})
            counts['rewrite tag kept'] += 1
        else:
            counts['untagged'] += 1
        r['provenance'] = prov
        if r.get('conceptId'): r['flags'] = [f for f in r['flags'] if f != 'concept_unmapped']
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        for r in rows: f.write(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + '\n')
print(dict(counts))
