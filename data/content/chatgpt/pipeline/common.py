import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
NORM = os.path.join(HERE, '../../normalized')
CODES = {"Anatomy":"ANA","Physiology":"PHY","Biochemistry":"BIO","Pathology":"PAT","Microbiology":"MIC","Pharmacology":"PHA","Forensic Medicine":"FMT","Community Medicine":"COM","ENT":"ENT","Ophthalmology":"OPH","Medicine":"MED","Surgery":"SUR","Obstetrics & Gynaecology":"OBG","Pediatrics":"PED","Orthopaedics":"ORT","Dermatology":"DER","Psychiatry":"PSY","Anaesthesia":"ANE","Radiology":"RAD"}
SUBJ = {v: k for k, v in CODES.items()}
def bd(b): return os.path.join(HERE, '..', b)
def jl(p): return [json.loads(l) for l in open(p) if l.strip()]
def wjl(p, rows):
    with open(p, 'w') as w:
        for r in rows: w.write(json.dumps(r, ensure_ascii=False) + '\n')
# The bank is split into one file per subject (data/content/normalized/questions/<CODE>.jsonl) so that
# no file nears GitHub's 100 MB limit. Rows in each file are sorted by (conceptId, id).
QDIR = os.path.join(NORM, 'questions')
def load_bank():
    import glob
    return [r for f in sorted(glob.glob(os.path.join(QDIR, '*.jsonl'))) for r in jl(f)]
def write_bank(rows):
    import glob
    by = {}
    for r in rows: by.setdefault(CODES[r['subject']], []).append(r)
    os.makedirs(QDIR, exist_ok=True)
    for f in glob.glob(os.path.join(QDIR, '*.jsonl')):
        if os.path.basename(f)[:-6] not in by: os.remove(f)
    for code, rs in by.items(): wjl(os.path.join(QDIR, code + '.jsonl'), sorted(rs, key=lambda x: (x['conceptId'], x['id'])))
def base_concepts():
    # concepts that existed before any ChatGPT batch, plus concepts created by earlier batches
    return json.load(open(os.path.join(NORM, 'concepts.json')))
