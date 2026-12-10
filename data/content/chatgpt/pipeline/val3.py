# usage: python3 -I val3.py W01 NN
import sys, os, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
B, n = sys.argv[1], sys.argv[2]; P3 = os.path.join(bd(B), 'pass3')
I = jl(os.path.join(P3, f'in-{n}.jsonl')); E = []
try: out = jl(os.path.join(P3, f'out-{n}.jsonl'))
except Exception as e: print('ERRORS: bad JSON', e); sys.exit()
src = {i['conceptId']: {q['id'] for q in i['questions']} for i in I}
if [o.get('conceptId') for o in out] != [i['conceptId'] for i in I]: E.append(f'conceptId list must match input order ({len(out)} vs {len(I)})')
for o in out:
    cid = o.get('conceptId'); core = o.get('core', ''); trap = o.get('trap', '')
    if not core or len(core) > 350: E.append(f'{cid}: core missing or >350 ({len(core)})')
    if len(trap) > 160 or (trap and not trap.startswith('Trap: ')): E.append(f'{cid}: trap must be "" or start "Trap: " and be <=160 ({len(trap)})')
    s = o.get('sourceIds', [])
    if not s or any(x not in src.get(cid, set()) for x in s): E.append(f'{cid}: sourceIds must be non-empty and only ids given for this concept')
    if re.search(r'\b(K|Na|Ca|Cl|H|Mg)\d?[+-](?![A-Za-z0-9])', core + trap): E.append(f'{cid}: use Unicode ions (K⁺, Ca²⁺)')
    mf = o.get('misfiled', [])
    if not isinstance(mf, list) or any(x not in src.get(cid, set()) for x in mf): E.append(f'{cid}: misfiled must list only ids given for this concept')
    if re.search(r'^\s*[-•*]|\n', core): E.append(f'{cid}: core must be plain sentences, no list/newline')
print('OK' if not E else f'{len(E)} ERRORS'); print('\n'.join(E[:40]))
