# Step 1-3 for one ChatGPT batch: unpack, convert to the bank's question shape, flag, find repeats.
# usage: python3 -I convert.py W01   (reads ../W01/raw.zip, writes ../W01/converted.jsonl + ../W01/intake.json)
# No AI. Never changes an answer key or a stem/option wording (except Unicode ions and the
# scripted select-two -> numbered-statements conversion, which keeps every statement's text).
import json, sys, os, re, zipfile, hashlib, random, csv, io, collections
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../normalized/pipeline'))
from ions import fix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import load_bank

B = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__)); BD = os.path.join(HERE, '..', B)
LEDGER = os.path.join(HERE, '../ledger.csv')
SUBJECTS = {"Anatomy","Physiology","Biochemistry","Pathology","Microbiology","Pharmacology","Forensic Medicine","Community Medicine","ENT","Ophthalmology","Medicine","Surgery","Obstetrics & Gynaecology","Pediatrics","Orthopaedics","Dermatology","Psychiatry","Anaesthesia","Radiology"}
ALIAS = {"Paediatrics":"Pediatrics","OBG":"Obstetrics & Gynaecology","Obstetrics and Gynaecology":"Obstetrics & Gynaecology","PSM":"Community Medicine","Anesthesia":"Anaesthesia","Orthopedics":"Orthopaedics","Forensic Medicine and Toxicology":"Forensic Medicine","Forensic Medicine and Ethics":"Forensic Medicine","Internal Medicine":"Medicine","General Surgery":"Surgery","Obstetrics and Gynecology":"Obstetrics & Gynaecology","Obstetrics & Gynecology":"Obstetrics & Gynaecology","Medical Microbiology and Human Immunology":"Microbiology","Medical Microbiology and Immunology":"Microbiology","Otorhinolaryngology":"ENT","Pediatrics":"Pediatrics"}

# ---- 1. unpack (zip members read in memory; nothing executed) and check checksums
z = zipfile.ZipFile(os.path.join(BD, 'raw.zip'))
files = {}
for n in z.namelist():
    if n.endswith('/'): continue
    files[n] = z.read(n)
def find(suffix): return [k for k in files if k.endswith(suffix)]
man = find('MANIFEST.sha256'); bad = []
if man:
    for line in files[man[0]].decode().splitlines():
        if not line.strip(): continue
        h, name = line.split(None, 1); name = name.strip().lstrip('*').lstrip('./')
        k = [x for x in files if x.endswith(name)]
        if not k or hashlib.sha256(files[k[0]]).hexdigest() != h: bad.append(name)
jl = lambda b: [json.loads(l) for l in b.decode().splitlines() if l.strip()]
Q = [q for k in sorted(find('.jsonl')) if '/questions/' in '/' + k for q in jl(files[k])]
K = {r['id']: r for r in jl(files[find('answer-keys.jsonl')[0]])} if find('answer-keys.jsonl') else {}
R = {r['id']: r for r in jl(files[find('blind-reviews.jsonl')[0]])} if find('blind-reviews.jsonl') else {}
H = {r['id']: r for r in csv.DictReader(io.StringIO(files[find('holds.csv')[0]].decode()))} if find('holds.csv') else {}

# holds the owner reviewed and released (W01/release-holds.json): kept as a visible flag, not a hold
RP = os.path.join(BD, 'release-holds.json')
RELEASED = set(json.load(open(RP))['ids']) if os.path.exists(RP) else set()

# ---- 2. convert
NEG = re.compile(r'\b(EXCEPT|NOT|false|incorrect)\b'); AOTA = re.compile(r'all of the above|none of the above|both (a|b)\b|all of these|none of these', re.I)
IMG = re.compile(r'\b(image shown|shown below|picture|photograph|figure|depicted|given below)\b', re.I)
ABS = re.compile(r"\b(always|never|necessarily|only|proves?|must|every|mandatory|solely|entirely|completely|all)\b", re.I)
FRAME = re.compile(r"\b(fictional|teaching (case|model|trace|archive)|in a model|a model (has|of|shows)|reference archive|archived study|planning slide|image conference|anatomical reconstruction)\b", re.I)
SEL2 = re.compile(r'\s*\(?\bSelect (two|TWO|2)\b\.?\)?\s*$')

def table(f):
    rows = '\n'.join(' · '.join(f"{h}: {c}" for h, c in zip(f.get('headers', []), r)) for r in f.get('rows', []))
    return f"\n{f.get('title', 'Table')}\n{rows}"

def anchors(refs):
    return [{"label": r.get('title', '')[:160], "url": r['url'], "locator": r.get('locator', ''), "checkedOn": r.get('date_or_version', '')} for r in refs]

out = []; problems = []; auto1 = []
known = {c['conceptId']: c['subject'] for c in json.load(open(os.path.join(HERE, '../../normalized/concepts.json')))}
for q in Q:
    if q.get('schema') == 'recall-bank/2':
        qid = q['id']; subj = ALIAS.get(q['subject'], q['subject'])
        if subj not in SUBJECTS or len(q.get('options', [])) != 4 or not isinstance(q.get('answerIndex'), int) or not 0 <= q['answerIndex'] < 4:
            problems.append(f'{qid}: bad subject/options/answerIndex'); continue
        flags = set(); st = (q.get('selfReview') or {}).get('state', 'pass')
        if st.startswith('held_'): flags.add(st)
        L = [len(o['text']) for o in q['options']]; a = q['answerIndex']
        if L[a] == max(L) and L.count(max(L)) == 1 and max(L) > 1.3 * sorted(L)[-2]: flags.add('longest_option_cue')
        wrong = [o['text'] for i, o in enumerate(q['options']) if i != a]
        if any(ABS.search(t) for t in wrong) and not ABS.search(q['options'][a]['text']): flags.add('absolute_word_cue')
        if FRAME.search(q['stem']): flags.add('artificial_frame')
        if NEG.search(q['stem']): flags.add('negative_stem')
        if len(q['stem']) > 300: flags.add('long_stem')
        cc = q.get('concept') or {}
        out.append({"id": qid, "conceptId": None, "subject": subj, "kind": None, "format": q.get('format', 'single_best'), "tier": None,
            "stem": fix(q['stem']), "options": [{"text": fix(o['text']), "rationale": fix(o.get('rationale', ''))} for o in q['options']], "answerIndex": a,
            "anchors": q.get('anchors', []), "flags": sorted(flags), "flagNote": (q.get('selfReview') or {}).get('note', '')[:140],
            "provenance": {"sourceFile": f"chatgpt/{B}/raw.zip", "batch": B, "originalSubject": q['subject'], "originalTitle": cc.get('title', ''),
                "originalAnswerMode": 'single_best', "chatgptState": st, "clinicalRiskGate": bool(q.get('clinicalRisk'))}})
        ex = cc.get('existingId'); old = ex in known and known[ex] == subj
        auto1.append({"id": qid, "subject": subj, "concept": ex if old else (cc.get('title') or 'Unnamed')[:40], "isNew": not old,
            **({} if old else {"aliases": [x.lower()[:25] for x in (cc.get('aliases') or [cc.get('title', 'x').lower()[:25]])][:5]}),
            "kind": q.get('kind') if q.get('kind') in ('trap', 'recall') else 'recall', "yield": q.get('yield') if q.get('yield') in ('high', 'medium', 'low') else 'medium',
            "flags": [], "note": ""})
        continue
    qid = q['id']; k = K.get(qid)
    if not k: problems.append(f'{qid}: no answer key'); continue
    subj = ALIAS.get(q['subject'], q['subject'])
    if subj not in SUBJECTS: problems.append(f'{qid}: unknown subject {subj}'); continue
    ch = q['choices']; ids = [c['id'] for c in ch]; corr = k['correct_choice_ids']; rat = k.get('choice_rationales', {})
    if any(c not in ids for c in corr): problems.append(f'{qid}: key not in choices'); continue
    flags = set(); fig = q.get('synthetic_figure')
    stem = q['stem'] + (table(fig) if fig else '')
    if fig: flags.add('synthetic_table')
    if q['answer_mode'] == 'single_best':
        if len(corr) != 1: problems.append(f'{qid}: single_best with {len(corr)} keys'); continue
        options = [{"text": fix(c['text']), "rationale": fix(rat.get(c['id'], ''))} for c in ch]
        ans = ids.index(corr[0]); fmt = 'single_best'
        wrong = [c['text'] for c in ch if c['id'] not in corr]; right = [ch[ans]['text']]
    else:
        if len(corr) != 2 or len(ch) != 4: problems.append(f'{qid}: multiple_correct needs 2 keys of 4'); continue
        n = {c['id']: i + 1 for i, c in enumerate(ch)}
        stem = SEL2.sub('', q['stem']).rstrip() + '\n' + '\n'.join(f"{i+1}. {c['text']}" for i, c in enumerate(ch)) + (table(fig) if fig else '')
        good = tuple(sorted(n[c] for c in corr)); bad_s = [i for i in range(1, 5) if i not in good]
        pairs = [(a, b) for a in range(1, 5) for b in range(a + 1, 5) if (a, b) != good]
        rnd = random.Random(qid)
        share = [p for p in pairs if len(set(p) & set(good)) == 1]   # plausible: one right, one wrong
        rnd.shuffle(share); picks = share[:3] if len(share) >= 3 else share + [p for p in pairs if p not in share][:3 - len(share)]
        allp = picks + [good]; rnd.shuffle(allp)
        rid = {i + 1: c['id'] for i, c in enumerate(ch)}
        def why(p):
            if p == good: return fix(' '.join(f"{i}: {rat.get(rid[i], '')}" for i in p))
            w = [i for i in p if i not in good]
            return fix(f"Statement{'s' if len(w) > 1 else ''} {' and '.join(map(str, w))} {'are' if len(w) > 1 else 'is'} not correct. " + ' '.join(rat.get(rid[i], '') for i in w))
        options = [{"text": f"{a} and {b}", "rationale": why((a, b))} for a, b in allp]
        ans = allp.index(good); fmt = 'multi_statement'; flags.add('converted_select_two')
        wrong = [c['text'] for c in ch if c['id'] not in corr]; right = [c['text'] for c in ch if c['id'] in corr]
    stem = fix(stem)
    if NEG.search(q['stem']): flags.add('negative_stem')
    if any(AOTA.search(c['text']) for c in ch): flags.add('aota')
    if IMG.search(q['stem']): flags.add('image_ref')
    if fmt == 'single_best':
        L = [len(o['text']) for o in options]
        if L[ans] == max(L) and L.count(max(L)) == 1 and max(L) > 1.3 * sorted(L)[-2]: flags.add('longest_option_cue')
    if any(ABS.search(t) for t in wrong) and not any(ABS.search(t) for t in right): flags.add('absolute_word_cue')
    if FRAME.search(q['stem']): flags.add('artificial_frame')
    if len(stem) > 300: flags.add('long_stem')
    st = q.get('review_state', ''); note = ''
    if st.startswith('held_') and qid in RELEASED: flags.add('chatgpt_clinical_gate')
    elif st.startswith('held_'): flags.add(st); note = (H.get(qid, {}).get('issues') or '')[:140]
    rv = R.get(qid, {})
    if rv.get('blind_disposition') == 'revise': flags.add('chatgpt_revise')
    if rv and rv.get('blind_key_agrees') is False: flags.add('key_doubtful'); note = note or 'ChatGPT blind solve disagreed with the key'
    out.append({"id": qid, "conceptId": None, "subject": subj, "kind": None, "format": fmt, "tier": None,
        "stem": stem, "options": options, "answerIndex": ans, "anchors": anchors(q.get('references', [])),
        "flags": sorted(flags), "flagNote": note,
        "provenance": {"sourceFile": f"chatgpt/{B}/raw.zip", "batch": B, "originalSubject": q['subject'], "originalTitle": q.get('topic', ''),
            "learningObjective": q.get('learning_objective', ''), "originalAnswerMode": q['answer_mode'], "originalKey": corr,
            "explanation": k.get('explanation', ''), "claims": [r.get('claim', '') for r in q.get('references', [])],
            "chatgptState": st, "chatgptBlind": rv.get('blind_disposition'), "clinicalRiskGate": q.get('clinical_risk_gate')}})

# ---- 3. repeats: exact (normalised stem) and near (word-shingle Jaccard >= 0.6, same subject, same keyed text)
norm = lambda s: re.sub(r'[^a-z0-9 ]', ' ', s.lower()).split()
def sh(s):
    w = norm(s); return {' '.join(w[i:i + 3]) for i in range(max(1, len(w) - 2))}
def key_text(r): return r['options'][r['answerIndex']]['text'].lower().strip()
prior = []
for r in load_bank():
    if r.get('provenance', {}).get('batch') != B: prior.append(r)
seen_hash = {}
for r in prior: seen_hash.setdefault(hashlib.sha1(' '.join(norm(r['stem'])).encode()).hexdigest(), r['id'])
idx = collections.defaultdict(list)
for r in prior: idx[r['subject']].append((r['id'], sh(r['stem']), key_text(r)))
dups = []
for r in out:
    h = hashlib.sha1(' '.join(norm(r['stem'])).encode()).hexdigest(); s = sh(r['stem']); kt = key_text(r); hit = None
    if h in seen_hash: hit = (seen_hash[h], 1.0)
    else:
        for pid, ps, pk in idx[r['subject']]:
            j = len(s & ps) / max(1, len(s | ps))
            if j >= 0.6 and (pk == kt or j >= 0.85): hit = (pid, round(j, 2)); break
    if hit:
        r['flags'] = sorted(set(r['flags']) | {'duplicate'}); r['provenance']['duplicateOf'] = hit[0]; dups.append((r['id'], *hit))
    seen_hash.setdefault(h, r['id']); idx[r['subject']].append((r['id'], s, kt))

if auto1:   # recall-bank/2 batches tag themselves: pass 1 is filled from their fields (pass 2 still merges new concepts)
    os.makedirs(os.path.join(BD, 'pass1'), exist_ok=True)
    keep = {r['id'] for r in out if 'duplicate' not in r['flags']}
    with open(os.path.join(BD, 'pass1', 'out-auto.jsonl'), 'w') as w:
        for r in auto1:
            if r['id'] in keep: w.write(json.dumps(r, ensure_ascii=False) + '\n')
with open(os.path.join(BD, 'converted.jsonl'), 'w') as w:
    for r in out: w.write(json.dumps(r, ensure_ascii=False) + '\n')
fc = collections.Counter(f for r in out for f in r['flags'])
info = {"batch": B, "files": len(files), "checksumFailures": bad, "questions": len(Q), "converted": len(out), "problems": problems,
        "byFormat": dict(collections.Counter(r['format'] for r in out)), "bySubject": dict(collections.Counter(r['subject'] for r in out)),
        "flags": dict(fc.most_common()), "duplicates": len(dups), "duplicateSample": dups[:20]}
json.dump(info, open(os.path.join(BD, 'intake.json'), 'w'), indent=1, ensure_ascii=False)
# ledger: one line per question across all batches (id, batch, subject, stem hash, topic)
rows = {}
if os.path.exists(LEDGER):
    for x in csv.DictReader(open(LEDGER)): rows[x['id']] = x
for r in out:
    rows[r['id']] = {"id": r['id'], "batch": B, "subject": r['subject'], "stemHash": hashlib.sha1(' '.join(norm(r['stem'])).encode()).hexdigest()[:16], "topic": r['provenance']['originalTitle']}
with open(LEDGER, 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=["id", "batch", "subject", "stemHash", "topic"]); w.writeheader()
    for x in sorted(rows.values(), key=lambda x: x['id']): w.writerow(x)
print(json.dumps({k: v for k, v in info.items() if k != 'duplicateSample'}, indent=1))
