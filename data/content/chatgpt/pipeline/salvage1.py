# usage: python3 -I salvage1.py W01 -> keeps every valid pass-1 record (fixing small slips), writes
# pass1/good.jsonl and pass1/redo-NN.jsonl inputs for whatever is missing or invalid.
import sys, os, glob, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B = sys.argv[1]; P = os.path.join(bd(B), 'pass1')
inp = {}; order = []
for f in sorted(glob.glob(os.path.join(P, 'in-*.jsonl'))):
    for r in jl(f): inp[r['id']] = r; order.append(r['id'])
# recall-bank/2 batches tag themselves: out-auto.jsonl is both the input list and the output.
AUTO = os.path.join(P, 'out-auto.jsonl')
if os.path.exists(AUTO):
    for r in jl(AUTO):
        if r['id'] not in inp: inp[r['id']] = r; order.append(r['id'])
known = {}
for f in glob.glob(os.path.join(P, 'concepts-*.txt')):
    for l in open(f):
        if l.strip(): known[l.split(' | ')[0]] = SUBJ[os.path.basename(f)[9:12]]
F = {"key_doubtful", "outdated", "weak_distractor", "multi_key", "title_mismatch"}
dec = json.JSONDecoder()
def records(path):
    s = open(path).read(); i = 0
    while i < len(s):
        while i < len(s) and s[i] in ' \n\r\t,': i += 1
        if i >= len(s): break
        try: o, i = dec.raw_decode(s, i); yield o
        except Exception:
            j = s.find('\n', i); i = len(s) if j < 0 else j + 1
def fixrec(r):
    if not isinstance(r, dict) or r.get('id') not in inp: return None
    s = r.get('subject')
    if s not in CODES: return None
    c = r.get('concept') or ''
    if isinstance(r.get('isNew'), str): r['isNew'] = r['isNew'].lower() == 'true'
    if c in known: r['isNew'] = False
    if r.get('isNew') is False:
        if c not in known: return None
        if known[c] != s: r['subject'] = known[c]
        r.pop('aliases', None)
    elif r.get('isNew') is True:
        if not c or re.fullmatch(r'[A-Z]{3}-[a-z0-9-]+', c): return None
        r['concept'] = c[:40].strip()
        a = [x.lower().strip()[:25] for x in (r.get('aliases') or []) if isinstance(x, str) and x.strip()]
        a = list(dict.fromkeys(a))[:5]
        if len(a) < 2: a = list(dict.fromkeys(a + [re.sub(r'\s*\(.*', '', c).lower()[:25], c.lower()[:25]]))[:5]
        if len(a) < 2: return None
        r['aliases'] = a
    else: return None
    if r.get('kind') not in ('trap', 'recall'): return None
    if r.get('yield') not in ('high', 'medium', 'low'): return None
    r['flags'] = [x for x in (r.get('flags') or []) if x in F]
    r['note'] = (r.get('note') or '')[:140]
    if {'key_doubtful', 'outdated'} & set(r['flags']) and not r['note']: r['flags'] = [x for x in r['flags'] if x not in ('key_doubtful', 'outdated')]
    return r
good = {}
for f in sorted(glob.glob(os.path.join(P, 'out-*.jsonl'))):
    for r in records(f):
        g = fixrec(r)
        if g: good[g['id']] = g
if os.path.exists(os.path.join(P, 'good.jsonl')):
    for r in jl(os.path.join(P, 'good.jsonl')): good.setdefault(r['id'], r)
wjl(os.path.join(P, 'good.jsonl'), [good[i] for i in order if i in good])
for f in glob.glob(os.path.join(P, 'redo-*.jsonl')): os.remove(f)
todo = [inp[i] for i in order if i not in good]; n = 0
for k in range(0, len(todo), 250):
    n += 1; wjl(os.path.join(P, f'redo-{n:02d}.jsonl'), todo[k:k + 250])
print('good', len(good), 'of', len(order), '| to redo', len(todo), 'in', n, 'files')
