# usage: python3 -I build.py W01
# Adds one ChatGPT batch to data/content/normalized/{concepts.json,questions.jsonl}. Idempotent: anything
# a previous run of the same batch added is removed first. Writes W01/REPORT.md. Checks keys and wording
# against the raw zip before writing anything.
import sys, os, glob, json, zipfile, collections, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../normalized/pipeline'))
from common import *
from ions import fix
B = sys.argv[1]; D = bd(B)
conv = {r['id']: r for r in jl(os.path.join(D, 'converted.jsonl'))}
p1 = {r['id']: r for f in glob.glob(os.path.join(D, 'pass1', 'out-*.jsonl')) for r in jl(f)}
qmap = json.load(open(os.path.join(D, 'qmap.json')))
new = {c['conceptId']: c for c in json.load(open(os.path.join(D, 'new-concepts.json')))}
cards = {o['conceptId']: o for f in glob.glob(os.path.join(D, 'pass3', 'out-*.jsonl')) for o in jl(f)}

# ---- independent check against the raw zip: key and wording unchanged
z = zipfile.ZipFile(os.path.join(D, 'raw.zip'))
raw = {json.loads(l)['id']: json.loads(l) for n in z.namelist() if n.startswith('questions/') and n.endswith('.jsonl') for l in z.read(n).decode().splitlines() if l.strip()}
keys = {json.loads(l)['id']: json.loads(l) for l in z.read('answer-keys.jsonl').decode().splitlines() if l.strip()} if 'answer-keys.jsonl' in z.namelist() else {}
E = []
for qid, q in raw.items():
    r = conv.get(qid)
    if not r: E.append(f'{qid}: missing after conversion'); continue
    if q.get('schema') == 'recall-bank/2':
        if [o['text'] for o in r['options']] != [fix(o['text']) for o in q['options']] or r['answerIndex'] != q['answerIndex'] or r['stem'] != fix(q['stem']): E.append(f'{qid}: changed')
        continue
    k = keys[qid]['correct_choice_ids']; ids = [c['id'] for c in q['choices']]
    if r['format'] == 'single_best':
        if [o['text'] for o in r['options']] != [fix(c['text']) for c in q['choices']]: E.append(f'{qid}: option wording changed')
        if ids[r['answerIndex']] != k[0]: E.append(f'{qid}: key changed')
        if not r['stem'].startswith(fix(q['stem'])): E.append(f'{qid}: stem changed')
    else:
        stmts = {i + 1: c for i, c in enumerate(q['choices'])}
        a, b = map(int, r['options'][r['answerIndex']]['text'].split(' and '))
        if sorted([stmts[a]['id'], stmts[b]['id']]) != sorted(k): E.append(f'{qid}: converted key does not match')
        if any(f"{i}. {fix(c['text'])}" not in r['stem'] for i, c in stmts.items()): E.append(f'{qid}: statement wording changed')
if E: print('REFUSING TO BUILD:', len(E), 'errors'); print('\n'.join(E[:30])); sys.exit(1)

# ---- assemble
NQ = os.path.join(NORM, 'questions.jsonl'); NC = os.path.join(NORM, 'concepts.json')
Q = [q for q in jl(NQ) if q.get('provenance', {}).get('batch') != B]
C = [c for c in json.load(open(NC)) if c.get('provenance', {}).get('batch') != B]
batch_ids = set(conv)
for c in C: c['questionIds'] = [i for i in c['questionIds'] if i not in batch_ids]
byid = {c['conceptId']: c for c in C}
for cid, n in new.items():
    k = cards.get(cid, {})
    byid[cid] = {"conceptId": cid, "subject": n['subject'], "title": n['title'], "aliases": n['aliases'],
        "card": {"core": k.get('core', ''), "trap": k.get('trap', ''), "sourceIds": k.get('sourceIds', [])}, "possiblyMisfiled": k.get('misfiled', []),
        "questionIds": [], "questionCount": 0, "readyForStudy": False, "review": {"status": "ai-normalised", "clinicianReviewedBy": None}, "provenance": {"batch": B}}
added = []; fc = collections.Counter(); yc = collections.Counter(); unm = []
for qid, r in conv.items():
    cid = qmap.get(qid); t = p1.get(qid)
    if not cid or not t: unm.append(qid); continue
    flags = set(r['flags']) | set(t['flags'])
    if t['yield'] == 'low': flags.add('low_yield')
    yc[t['yield']] += 1
    note = '; '.join(x for x in (r['flagNote'], t.get('note', '')) if x)[:280]
    q = dict(r, conceptId=cid, subject=byid[cid]['subject'], kind=t['kind'], tier='A' if r['provenance'].get('clinicalRiskGate') else 'B',
             flags=sorted(flags), flagNote=note, provenance=dict(r['provenance'], yield_=t['yield']))
    q['provenance']['yield'] = q['provenance'].pop('yield_')
    added.append(q); byid[cid]['questionIds'].append(qid); fc.update(flags)
for c in byid.values(): c['questionIds'] = sorted(set(c['questionIds'])); c['questionCount'] = len(c['questionIds'])
outC = sorted(byid.values(), key=lambda c: (c['subject'], c['title']))
allQ = sorted(Q + added, key=lambda x: (x['subject'], x['conceptId'], x['id']))
assert len({q['id'] for q in allQ}) == len(allQ), 'duplicate question ids'
json.dump(outC, open(NC, 'w'), ensure_ascii=False, indent=1)
wjl(NQ, allQ)

# ---- report
importable = [q for q in added if not ({'held_clinical', 'held_editorial', 'duplicate', 'key_doubtful'} & set(q['flags']))]
with open(os.path.join(D, 'REPORT.md'), 'w') as w:
    w.write(f"# ChatGPT batch {B}: normalisation report\n\n")
    w.write(f"Questions: {len(added)} added ({len(unm)} unmapped). Importable now (not held, not a repeat, key not in doubt): **{len(importable)}**.\n\n")
    w.write(f"Concepts: {len(new)} new; {len({q['conceptId'] for q in added if q['conceptId'] not in new})} existing concepts gained questions. Cards written for new concepts: {sum(1 for c in new if cards.get(c, {}).get('core'))}.\n\n")
    w.write("## By subject\n\n| Subject | Questions | Importable | Low yield | New concepts |\n|---|---|---|---|---|\n")
    for s in sorted({q['subject'] for q in added}):
        qs = [q for q in added if q['subject'] == s]
        w.write(f"| {s} | {len(qs)} | {sum(1 for q in qs if q in importable)} | {sum(1 for q in qs if 'low_yield' in q['flags'])} | {sum(1 for c in new.values() if c['subject'] == s)} |\n")
    w.write("\n## Yield (Haiku's estimate of NEET-PG relevance)\n\n| Yield | Questions |\n|---|---|\n")
    for k in ('high', 'medium', 'low'): w.write(f"| {k} | {yc[k]} |\n")
    w.write("\n## Flags (nothing was changed; for review)\n\n| Flag | Questions |\n|---|---|\n")
    for k, v in fc.most_common(): w.write(f"| {k} | {v} |\n")
    kd = [q for q in added if 'key_doubtful' in q['flags'] or 'outdated' in q['flags']]
    w.write(f"\n## Key in doubt or outdated ({len(kd)})\n\n| ID | Concept | Note |\n|---|---|---|\n")
    for q in kd: w.write(f"| {q['id']} | {q['conceptId']} | {q['flagNote'].replace('|', '/')} |\n")
    n = collections.Counter(min(c['questionCount'], 10) for c in outC)
    w.write(f"\n## Whole bank after this batch\n\nQuestions {len(allQ)} · Concepts {len(outC)} · Concepts with ≥5 questions: {sum(1 for c in outC if c['questionCount'] >= 5)}\n")
print('bank questions', len(allQ), 'concepts', len(outC), '| batch added', len(added), 'importable', len(importable), 'unmapped', len(unm))
print(dict(fc.most_common()))
