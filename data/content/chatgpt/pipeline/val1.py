# usage: python3 -I val1.py W01 ANA-01
import sys, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B, n = sys.argv[1], sys.argv[2]; P = os.path.join(bd(B), 'pass1')
I = jl(os.path.join(P, f'in-{n}.jsonl') if os.path.exists(os.path.join(P, f'in-{n}.jsonl')) else os.path.join(P, f'{n}.jsonl')); ids = [x['id'] for x in I]
known = {}
for f in os.listdir(P):
    if f.startswith('concepts-'):
        for l in open(os.path.join(P, f)):
            if l.strip(): known[l.split(' | ')[0]] = f[9:12]
F = {"key_doubtful", "outdated", "weak_distractor", "multi_key", "title_mismatch"}
E = []
try: O = jl(os.path.join(P, f'out-{n}.jsonl'))
except Exception as e: print('ERRORS: bad JSON', e); sys.exit()
for r in O:
    rid = r.get('id'); s = r.get('subject')
    if s not in CODES: E.append(f'{rid}: bad subject {s!r}'); continue
    c = r.get('concept', '')
    if r.get('isNew') is False:
        if c not in known: E.append(f'{rid}: concept {c!r} is not an existing conceptId (isNew false)')
        elif known[c] != CODES[s]: E.append(f'{rid}: concept {c} belongs to {known[c]}, not {s}')
    elif r.get('isNew') is True:
        if not c or len(c) > 40 or re.fullmatch(r'[A-Z]{3}-[a-z0-9-]+', c): E.append(f'{rid}: new concept must be a plain title <=40 chars')
        a = r.get('aliases')
        if not isinstance(a, list) or not 2 <= len(a) <= 5 or any(not isinstance(x, str) or len(x) > 25 or x != x.lower() for x in a): E.append(f'{rid}: aliases must be 2-5 lowercase strings <=25 chars')
    else: E.append(f'{rid}: isNew must be true or false')
    if r.get('kind') not in ('trap', 'recall'): E.append(f'{rid}: kind must be trap|recall')
    if r.get('yield') not in ('high', 'medium', 'low'): E.append(f'{rid}: yield must be high|medium|low')
    fl = r.get('flags')
    if not isinstance(fl, list) or any(x not in F for x in fl): E.append(f'{rid}: bad flags {fl}')
    nt = r.get('note', '')
    if not isinstance(nt, str) or len(nt) > 140: E.append(f'{rid}: note >140')
    if isinstance(fl, list) and {'key_doubtful', 'outdated'} & set(fl) and not nt: E.append(f'{rid}: flag needs note')
got = [r.get('id') for r in O]
if got != ids: E.append(f'id list mismatch: {len(got)} records vs {len(ids)} inputs; first missing {[x for x in ids if x not in got][:5]} (order must match)')
print('OK' if not E else f'{len(E)} ERRORS'); print('\n'.join(E[:40]))
