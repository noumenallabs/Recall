"""Check the concept decisions for the reworded MedMCQA questions before they are applied.

Standard library only. Run from the repository root:  python3 data/content/medmcqa/build/concept-check.py
Exit code 0 means no errors. Read-only: it changes no file.

Reads data/content/medmcqa/concepts/:
  decisions/<subject>.jsonl  one line per question: {"id": ..., "conceptId": ...}
  proposed/<subject>.jsonl   one line per new concept:
                             {"conceptId", "subject", "title", "aliases": [...], "card": {"core", "trap"}}
Every question that has no Recall concept (what concept-work.py lists) needs exactly one decision, naming an
existing concept of the same subject (data/content/normalized/concepts.json) or a proposed one.
"""
import collections, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concept_index import ROOT, load_concepts, read_rows, bank_files, needs_concept

OUT = os.path.join(ROOT, 'data/content/medmcqa/concepts')
SOURCE = os.path.join(ROOT, 'data/content/medmcqa/questions')
CONCEPT_ID_RE = re.compile(r'^[A-Z]{3}-[a-z0-9]+(?:-[a-z0-9]+)*$')
CODES = {
    'Anatomy': 'ANA', 'Anaesthesia': 'ANE', 'Biochemistry': 'BIO', 'Community Medicine': 'COM', 'Dermatology': 'DER',
    'ENT': 'ENT', 'Forensic Medicine': 'FMT', 'Medicine': 'MED', 'Microbiology': 'MIC', 'Obstetrics & Gynaecology': 'OBG',
    'Ophthalmology': 'OPH', 'Orthopaedics': 'ORT', 'Pathology': 'PAT', 'Pediatrics': 'PED', 'Pharmacology': 'PHA',
    'Physiology': 'PHY', 'Psychiatry': 'PSY', 'Radiology': 'RAD', 'Surgery': 'SUR',
}
COPY_RUN = 10      # words in a row shared with a question's text count as copying
SET_SIZE = 240     # the importer splits a concept with more questions than this

def norm(s): return ' '.join(re.findall(r'[a-z0-9]+', (s or '').lower()))
def words(s): return re.findall(r'[a-z0-9]+', (s or '').lower())

def runs(text, n=COPY_RUN):
    w = words(text)
    return {tuple(w[i:i + n]) for i in range(len(w) - n + 1)}

def load_dir(name):
    """{slug: [(line number, record or None)]} for one output folder."""
    folder, out = os.path.join(OUT, name), {}
    if not os.path.isdir(folder): return out
    for fname in sorted(os.listdir(folder)):
        if not fname.endswith('.jsonl'): continue
        rows = []
        for n, line in enumerate(open(os.path.join(folder, fname), encoding='utf-8'), 1):
            if not line.strip(): continue
            try: rows.append((n, json.loads(line)))
            except ValueError: rows.append((n, None))
        out[fname[:-6]] = rows
    return out

def check():
    errors, warnings = [], []
    err = lambda where, msg: errors.append(f'{where}: {msg}')
    concepts = load_concepts()
    by_id = {c['conceptId']: c for c in concepts}
    existing_titles = collections.defaultdict(dict)
    for c in concepts: existing_titles[c['subject']][norm(c['title'])] = c['conceptId']

    open_q, slug_subject, text_of = {}, {}, {}
    for path in bank_files():
        slug = os.path.basename(path)[:-6]
        for r in read_rows(path):
            if needs_concept(r, by_id):
                open_q[r['id']] = (slug, r['subject'])
                slug_subject[slug] = r['subject']
                text_of[r['id']] = ' '.join([r['stem']] + [o['text'] + ' ' + (o.get('rationale') or '') for o in r['options']])
    for path in sorted(os.listdir(SOURCE)) if os.path.isdir(SOURCE) else []:
        if not path.endswith('.jsonl'): continue
        for r in read_rows(os.path.join(SOURCE, path)):
            rid = r.get('id')
            if rid in text_of: text_of[rid] += ' ' + r['stem'] + ' ' + ' '.join(o['text'] for o in r['options'])

    proposed = {}
    for slug, rows in load_dir('proposed').items():
        for n, c in rows:
            where = f'proposed/{slug}.jsonl:{n}'
            if not isinstance(c, dict): err(where, 'not a JSON object'); continue
            cid, subject = c.get('conceptId'), c.get('subject')
            if slug not in slug_subject and slug not in {os.path.basename(p)[:-6] for p in bank_files()}:
                err(where, 'file name is not a subject file name'); continue
            if subject not in CODES: err(where, f'unknown subject {subject!r}'); continue
            if slug in slug_subject and subject != slug_subject[slug]: err(where, f'subject {subject!r} is not this file\'s subject'); continue
            if not isinstance(cid, str) or not CONCEPT_ID_RE.match(cid) or len(cid) > 78 or not cid.startswith(CODES[subject] + '-'):
                err(where, f'conceptId must be {CODES[subject]}- then lower-case words joined by -, at most 78 characters'); continue
            if '-medmcqa-' in cid: err(where, 'conceptId must not contain -medmcqa- (reserved for the importer\'s sets)'); continue
            if cid in by_id: err(where, f'{cid} already exists in concepts.json; use it in decisions instead'); continue
            if cid in proposed: err(where, f'{cid} proposed twice'); continue
            title, aliases, card = c.get('title'), c.get('aliases'), c.get('card')
            if not isinstance(title, str) or not 3 <= len(title.strip()) <= 80 or title != title.strip():
                err(where, 'title must be 3 to 80 characters with no outer spaces'); continue
            if norm(title) in existing_titles[subject]:
                err(where, f'title matches existing concept {existing_titles[subject][norm(title)]}; use that one'); continue
            if not isinstance(aliases, list) or len(aliases) > 8 or any(not isinstance(a, str) or not a.strip() or len(a) > 60 for a in aliases):
                err(where, 'aliases must be a list of at most 8 non-empty strings of at most 60 characters'); continue
            if not isinstance(card, dict) or set(card) - {'core', 'trap'}:
                err(where, 'card must be {"core": ..., "trap": ...} and nothing else'); continue
            core, trap = card.get('core'), card.get('trap')
            if not isinstance(core, str) or not 60 <= len(core) <= 450: err(where, 'card.core must be 60 to 450 characters'); continue
            if not isinstance(trap, str) or not trap.startswith('Trap: ') or not 30 <= len(trap) <= 300:
                err(where, 'card.trap must start with "Trap: " and be 30 to 300 characters'); continue
            if set(c) - {'conceptId', 'subject', 'title', 'aliases', 'card'}: err(where, 'unexpected fields'); continue
            proposed[cid] = dict(c, _where=where)

    seen_title = {}
    for cid, c in proposed.items():
        key = (c['subject'], norm(c['title']))
        if key in seen_title: err(c['_where'], f'same title as proposed {seen_title[key]}')
        else: seen_title[key] = cid

    decided, members = {}, collections.defaultdict(list)
    for slug, rows in load_dir('decisions').items():
        for n, d in rows:
            where = f'decisions/{slug}.jsonl:{n}'
            if not isinstance(d, dict) or set(d) != {'id', 'conceptId'}: err(where, 'must be exactly {"id": ..., "conceptId": ...}'); continue
            qid, cid = d['id'], d['conceptId']
            if qid not in open_q: err(where, f'{qid} is not an open question (see concept-work.py)'); continue
            if qid in decided: err(where, f'{qid} decided twice'); continue
            qslug, subject = open_q[qid]
            if slug != qslug: err(where, f'{qid} belongs in decisions/{qslug}.jsonl'); continue
            target = by_id.get(cid) or proposed.get(cid)
            if target is None: err(where, f'{cid} is neither an existing nor a proposed concept'); continue
            if target['subject'] != subject: err(where, f'{cid} is a {target["subject"]} concept; the question is {subject}'); continue
            decided[qid] = cid
            members[cid].append(qid)

    missing = [q for q in open_q if q not in decided]
    if missing: errors.append(f'{len(missing)} open questions have no decision (first: {sorted(missing)[0]})')
    for cid, c in proposed.items():
        if not members[cid]: err(c['_where'], f'{cid} is used by no decision')
        text = c['card']['core'] + ' ' + c['card']['trap'] + ' ' + c['title']
        mine = runs(text)
        for qid in members[cid]:
            if mine & runs(text_of[qid]):
                err(c['_where'], f'card copies {COPY_RUN}+ words in a row from question {qid}; write it in your own words'); break

    # Advice only: these do not fail the check.
    sizes = collections.Counter({cid: len(q) for cid, q in members.items() if cid in proposed})
    if proposed:
        single = sum(1 for n in sizes.values() if n == 1)
        if single / len(proposed) > 0.3:
            warnings.append(f'{single} of {len(proposed)} new concepts have one question; merge narrow ones into broader topics')
    big = [cid for cid, q in members.items() if len(q) > SET_SIZE]
    if big: warnings.append(f'{len(big)} concepts get more than {SET_SIZE} questions; the importer splits those into sets: {", ".join(sorted(big)[:5])}')
    per_subject = collections.defaultdict(list)
    for cid, c in proposed.items(): per_subject[c['subject']].append((set(words(c['title'])), cid))
    close = 0
    for subject, items in per_subject.items():
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                a, b = items[i][0], items[j][0]
                if a and b and len(a & b) / len(a | b) >= 0.8: close += 1
    if close: warnings.append(f'{close} pairs of new concepts in one subject have near-identical titles; check for repeats')

    stats = {
        'open questions': len(open_q), 'decided': len(decided),
        'on existing concepts': sum(1 for c in decided.values() if c in by_id),
        'on new concepts': sum(1 for c in decided.values() if c in proposed),
        'new concepts': len(proposed), 'new concepts used': sum(1 for c in proposed if members[c]),
    }
    return errors, warnings, stats, {'proposed': proposed, 'decided': decided, 'members': members, 'by_id': by_id}

def main():
    errors, warnings, stats, _ = check()
    for k, v in stats.items(): print(f'{k}: {v}')
    for w in warnings: print(f'warning: {w}')
    for e in errors[:200]: print(f'error: {e}')
    if len(errors) > 200: print(f'... and {len(errors) - 200} more errors')
    print('OK' if not errors else f'{len(errors)} errors')
    sys.exit(1 if errors else 0)

if __name__ == '__main__':
    main()
