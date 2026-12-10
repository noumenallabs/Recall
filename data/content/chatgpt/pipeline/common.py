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
def base_concepts():
    # concepts that existed before any ChatGPT batch, plus concepts created by earlier batches
    return json.load(open(os.path.join(NORM, 'concepts.json')))
