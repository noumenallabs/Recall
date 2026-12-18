"""Apply checked concept decisions to the reworded MedMCQA bank.

Standard library only. Run from the repository root:  python3 data/content/medmcqa/build/concept-apply.py
Runs concept-check.py's checks first and changes nothing if any fails. Then:
  - sets conceptId on each decided question in data/content/medmcqa/reworded/, with
    provenance.conceptMatch = {"method": "agent-decision-v1"}, and drops the concept_unmapped flag
  - flags held_concept on questions whose concept is listed in data/content/medmcqa/concepts/held-concepts.json
    (concepts that a review found too broad or on the wrong subject); the importer keeps those questions out
  - writes data/content/medmcqa/concepts/new-concepts.json, the proposed concepts that questions use, in
    concepts.json's shape (cards are AI-written and marked readyForStudy false), which the importer loads
    beside concepts.json
Re-running with the same decisions gives the same files.
"""
import importlib.util, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concept_index import NEW_CONCEPTS, AGENT_METHOD, read_rows, write_rows, bank_files

spec = importlib.util.spec_from_file_location('concept_check', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'concept-check.py'))
cc = importlib.util.module_from_spec(spec); spec.loader.exec_module(cc)
METHOD = AGENT_METHOD
HELD = os.path.join(os.path.dirname(NEW_CONCEPTS), 'held-concepts.json')

def main():
    errors, warnings, stats, d = cc.check()
    if errors:
        for e in errors[:50]: print(f'error: {e}')
        print(f'{len(errors)} errors; nothing applied. Fix them and run again.')
        sys.exit(1)
    decided, proposed, members = d['decided'], d['proposed'], d['members']
    held = json.load(open(HELD, encoding='utf-8')) if os.path.exists(HELD) else {}
    unknown = sorted(set(held) - set(proposed))
    if unknown:
        print(f'error: held-concepts.json names concepts not in proposed/: {", ".join(unknown[:10])}; nothing applied.')
        sys.exit(1)
    changed = held_q = 0
    for path in bank_files():
        rows = read_rows(path)
        for r in rows:
            cid = decided.get(r['id'])
            if cid is None: continue
            r['conceptId'] = cid
            r['provenance'] = {**{k: v for k, v in r['provenance'].items() if k != 'conceptMatch'}, 'conceptMatch': {'method': METHOD}}
            r['flags'] = [f for f in r['flags'] if f not in ('concept_unmapped', 'held_concept')]
            if cid in held:
                r['flags'].append('held_concept'); held_q += 1
            changed += 1
        write_rows(path, rows)
    out = []
    for cid in sorted(proposed):
        c, ids = proposed[cid], sorted(members[cid])
        out.append({
            'conceptId': cid, 'subject': c['subject'], 'title': c['title'], 'aliases': c['aliases'],
            'card': {'core': c['card']['core'], 'trap': c['card']['trap'], 'sourceIds': ids[:8]},
            'questionIds': ids, 'questionCount': len(ids), 'readyForStudy': False,
            'review': {'status': 'ai-generated', 'clinicianReviewedBy': None},
            'provenance': {'batch': 'medmcqa', 'conceptMatch': METHOD},
        })
    os.makedirs(os.path.dirname(NEW_CONCEPTS), exist_ok=True)
    with open(NEW_CONCEPTS, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, ensure_ascii=False, indent=1); f.write('\n')
    for w in warnings: print(f'warning: {w}')
    print(f'questions tagged: {changed} ({held_q} held on {len(held)} held concepts); new concepts written: {len(out)}')

if __name__ == '__main__':
    main()
