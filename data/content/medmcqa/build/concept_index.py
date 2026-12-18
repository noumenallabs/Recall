"""Shared helpers for the MedMCQA concept scripts: BM25 over Recall's concepts, one index per subject.

Standard library only. Paths are relative to the repository root, which must be the working directory.
"""
import json, glob, math, re, collections, os
ROOT = os.getcwd()
DATA = os.path.join(ROOT, 'data/content/medmcqa/reworded')
CONCEPTS = os.path.join(ROOT, 'data/content/normalized/concepts.json')
NEW_CONCEPTS = os.path.join(ROOT, 'data/content/medmcqa/concepts/new-concepts.json')
HOLD_FLAGS = {'held_clinical', 'held_editorial', 'duplicate'}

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

def build_index(concepts):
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
    return index


def rank(index, r, k):
    """Top k (conceptId, unrounded score) for a record's stem, keyed option (x2 each) and keyed explanation."""
    docs, post, idf = index[r['subject']]
    key = r['options'][r['answerIndex']]
    q = collections.Counter(toks(r['stem']) * 2 + toks(key['text']) * 2 + toks(key.get('rationale') or ''))
    score = collections.defaultdict(float)
    for w, qf in q.items():
        for i, s in post.get(w, ()): score[i] += idf[w] * s * (1 + math.log(qf))
    top = sorted(score.items(), key=lambda x: (-x[1], docs[x[0]][0]))[:k]
    return [(docs[i][0], s) for i, s in top]

def load_concepts():
    return json.load(open(CONCEPTS, encoding='utf-8'))

def read_rows(path):
    return [json.loads(l) for l in open(path, encoding='utf-8') if l.strip()]

def write_rows(path, rows):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        for r in rows: f.write(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + '\n')

def bank_files():
    return sorted(glob.glob(os.path.join(DATA, '*.jsonl')))

def is_past_exam(r):
    return 'past_exam_label' in r['flags'] or bool(r['provenance'].get('examLabel'))

AGENT_METHOD = 'agent-decision-v1'

def needs_concept(r, by_id):
    """Train questions that reach students and had no concept in concepts.json before the agent's decisions
    were applied (the importer's MedMCQA sets otherwise). Applied questions stay in this set, so the check
    and the apply step give the same answer when run again."""
    if r['provenance']['split'] != 'train' or HOLD_FLAGS & set(r['flags']) or is_past_exam(r): return False
    if (r['provenance'].get('conceptMatch') or {}).get('method') == AGENT_METHOD: return True
    c = by_id.get(r.get('conceptId'))
    return not (c and c['subject'] == r['subject'])
