"""Builds the ChatGPT sourcing work list for the 10,000-question share.

Run: python3 content/sourcing/build-worklist.py <concepts.json>
concepts.json: [{"subject","title","q"}] exported from traps.concepts (live bank).
Writes worklist.csv and existing/<subject>.txt next to this file.
"""
import csv, json, math, re, sys
from pathlib import Path

HERE = Path(__file__).parent
QUESTIONS_PER_PACK = 4      # one concept pack yields about 4 questions
KEEP_RATE = 0.7             # about 30% of packs fail verification
RESEARCH_PER_FILE = 15
DEEPEN_PER_FILE = 10
IMAGES_PER_FILE = 10

# subject: (new questions from ChatGPT, of which image questions, code, topics)
PLAN = {
 'Radiology': (689, 250, 'RAD', ['Radiation physics and protection', 'Imaging modalities: X-ray, CT, MRI, ultrasound', 'Contrast agents and reactions', 'Chest X-ray signs', 'Lung and pleura imaging', 'Cardiac and vascular imaging', 'GI tract imaging and barium signs', 'Hepatobiliary and pancreatic imaging', 'Genitourinary imaging', 'Neuroradiology: brain CT and MRI', 'Spine imaging', 'Musculoskeletal imaging and bone tumours', 'Paediatric radiology', 'Obstetric and gynaecological ultrasound', 'Interventional radiology', 'Radiotherapy basics', 'Nuclear medicine scans']),
 'Psychiatry': (647, 0, 'PSY', ['Psychopathology: signs and symptoms', 'Schizophrenia and other psychoses', 'Mood disorders', 'Anxiety, OCD and trauma-related disorders', 'Somatic symptom and dissociative disorders', 'Alcohol use disorders', 'Opioid, cannabis and other substance use', 'Personality disorders', 'Child psychiatry: ADHD, autism, intellectual disability', 'Eating and sleep disorders', 'Sexual dysfunction and gender', 'Delirium and dementia', 'Antipsychotics', 'Antidepressants and mood stabilisers', 'Anxiolytics, hypnotics and ECT', 'Psychotherapy and defence mechanisms', 'Mental Healthcare Act 2017 and psychiatric emergencies']),
 'Anaesthesia': (643, 0, 'ANA', ['Preoperative assessment and ASA grading', 'Airway assessment and management', 'Inhalational agents', 'Intravenous induction agents', 'Opioids and analgesia', 'Neuromuscular blockers and reversal', 'Local anaesthetics', 'Spinal and epidural anaesthesia', 'Peripheral nerve blocks', 'Monitoring in anaesthesia', 'Anaesthesia machine and breathing circuits', 'Oxygen therapy and mechanical ventilation', 'Fluids, electrolytes and blood transfusion', 'CPR, BLS and ACLS', 'Complications: malignant hyperthermia, aspiration', 'Obstetric and paediatric anaesthesia', 'Pain management and ICU']),
 'Dermatology': (620, 200, 'DER', ['Skin structure and lesion terminology', 'Bacterial skin infections', 'Leprosy', 'Fungal infections', 'Viral skin infections', 'Scabies and pediculosis', 'Sexually transmitted infections', 'Eczema and dermatitis', 'Psoriasis and papulosquamous disorders', 'Vesiculobullous disorders', 'Pigmentary disorders', 'Acne and rosacea', 'Hair and nail disorders', 'Genodermatoses', 'Drug reactions: SJS/TEN and others', 'Cutaneous signs of systemic disease', 'Skin tumours', 'Dermatological therapy']),
 'ENT': (862, 60, 'ENT', ['Ear anatomy and physiology', 'Hearing tests and audiology', 'External ear disorders', 'Otitis media and its complications', 'Otosclerosis', 'Inner ear, vertigo and tinnitus', 'Facial nerve', 'Nose and paranasal sinus anatomy', 'Sinusitis', 'Epistaxis', 'Nasal polyps and sinonasal tumours', 'Tonsils, adenoids and pharyngeal abscesses', 'Nasopharynx: angiofibroma and carcinoma', 'Larynx anatomy and benign disorders', 'Laryngeal cancer', 'Airway and tracheostomy', 'Oesophagus and deep neck spaces', 'Salivary glands']),
 'Ophthalmology': (872, 150, 'OPH', ['Eye anatomy and embryology', 'Optics and refraction', 'Conjunctiva', 'Cornea', 'Sclera and uvea', 'Lens and cataract', 'Glaucoma', 'Diabetic and hypertensive retinopathy', 'Retinal vascular occlusions and detachment', 'Retinoblastoma and ocular tumours', 'Pupil, optic nerve and visual pathway', 'Squint and ocular motility', 'Orbit', 'Eyelids and lacrimal system', 'Ocular trauma', 'Community ophthalmology and national programme', 'Ocular pharmacology']),
 'Forensic Medicine': (827, 80, 'FMT', ['Legal procedure: BNS, BNSS, BSA and courts', 'Medical ethics, consent and negligence', 'Identification: age, sex, fingerprints, DNA', 'Death and postmortem changes', 'Autopsy', 'Mechanical injuries', 'Firearm injuries', 'Regional injuries', 'Thermal and electrical injuries', 'Asphyxial deaths', 'Sexual offences and POCSO', 'Infanticide and child abuse', 'General toxicology', 'Corrosives and metallic poisons', 'Plant and animal poisons', 'Drugs of abuse and forensic psychiatry']),
 'Orthopaedics': (625, 80, 'ORT', ['Fracture basics and healing', 'Upper limb fractures', 'Lower limb fractures', 'Spinal injuries', 'Dislocations', 'Peripheral nerve injuries', 'Bone and joint infections, including spinal TB', 'Bone tumours', 'Metabolic bone disease', 'Paediatric orthopaedics: CTEV, DDH, Perthes, SCFE', 'Arthritis', 'Knee and sports injuries', 'Amputation and prosthetics']),
 'Pediatrics': (1024, 30, 'PED', ['Growth and anthropometry', 'Developmental milestones', 'Nutrition and severe acute malnutrition', 'Neonatology', 'Immunisation: Universal Immunisation Programme', 'Genetic syndromes', 'Paediatric infections', 'Paediatric respiratory disorders', 'Congenital heart disease', 'Paediatric GI and liver', 'Paediatric nephrology', 'Paediatric neurology', 'Paediatric haematology and oncology', 'Paediatric endocrinology', 'Inborn errors of metabolism', 'IMNCI and adolescent health']),
 'Biochemistry': (1033, 0, 'BIO', ['Carbohydrate metabolism', 'Lipid metabolism', 'Amino acid metabolism and disorders', 'Proteins and enzymes', 'Fat-soluble vitamins', 'Water-soluble vitamins', 'Minerals and trace elements', 'Nucleotide metabolism', 'DNA replication, transcription and translation', 'Molecular techniques: PCR, blotting, sequencing', 'Heme and bilirubin metabolism', 'Bioenergetics and oxidative phosphorylation', 'Acid-base balance and electrolytes', 'Organ function tests', 'Hormones and signal transduction']),
 'Anatomy': (1527, 150, 'ANT', ['General anatomy', 'General embryology', 'Histology', 'Upper limb', 'Lower limb', 'Thorax', 'Abdomen', 'Pelvis and perineum', 'Head and neck', 'Neuroanatomy', 'Genetics']),
 'Physiology': (631, 0, 'PHY', ['General physiology', 'Nerve and muscle', 'Blood', 'Cardiovascular physiology', 'Respiratory physiology', 'Renal physiology', 'Gastrointestinal physiology', 'Endocrine physiology', 'Reproductive physiology', 'Central nervous system and special senses']),
}

def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def main(path):
    concepts = json.load(open(path))
    by_subject = {}
    for c in concepts: by_subject.setdefault(c['subject'], []).append(c)
    (HERE / 'existing').mkdir(exist_ok=True)
    rows, totals = [], []
    for subject, (new_q, image_q, code, topics) in PLAN.items():
        have = sorted(by_subject.get(subject, []), key=lambda c: c['title'].lower())
        (HERE / 'existing' / f'{slug(subject)}.txt').write_text(
            f'# {subject}: concepts already in the bank ({len(have)}). Research prompt: do not return these as new concepts.\n'
            + '\n'.join(c['title'] for c in have) + '\n')
        packs = math.ceil((new_q - image_q) / QUESTIONS_PER_PACK / KEEP_RATE)
        # Deepen existing concepts first where the bank is thin on them (fewest questions first).
        deepen = min(len(have), round(packs * 0.4))
        research = packs - deepen
        n = 0
        # Research files go round-robin over the topics; a topic's parts run in one ChatGPT chat.
        files = max(1, round(research / RESEARCH_PER_FILE))
        counts = {t: 0 for t in topics}
        order = [topics[i % len(topics)] for i in range(files)]
        for t in order: counts[t] += 1
        seen = {t: 0 for t in topics}
        for topic in sorted(order, key=topics.index):
            seen[topic] += 1
            n += 1
            rows.append({'file': f'{code}-R{n:03d}', 'subject': subject, 'prompt': '1-research', 'topic': topic,
                         'part': f'{seen[topic]} of {counts[topic]}', 'count': RESEARCH_PER_FILE, 'concepts': '', 'est_questions': round(RESEARCH_PER_FILE * QUESTIONS_PER_PACK * KEEP_RATE)})
        thin = sorted(have, key=lambda c: (c['q'], c['title'].lower()))[:deepen]
        for i in range(0, len(thin), DEEPEN_PER_FILE):
            batch = thin[i:i + DEEPEN_PER_FILE]
            n += 1
            rows.append({'file': f'{code}-D{n:03d}', 'subject': subject, 'prompt': '2-deepen', 'topic': '', 'part': '',
                         'count': len(batch), 'concepts': ' | '.join(c['title'] for c in batch), 'est_questions': round(len(batch) * QUESTIONS_PER_PACK * KEEP_RATE)})
        for i in range(round(image_q / IMAGES_PER_FILE / KEEP_RATE)):
            topic = topics[i % len(topics)]
            n += 1
            rows.append({'file': f'{code}-I{n:03d}', 'subject': subject, 'prompt': '3-images', 'topic': topic, 'part': '',
                         'count': IMAGES_PER_FILE, 'concepts': '', 'est_questions': round(IMAGES_PER_FILE * KEEP_RATE)})
        mine = [r for r in rows if r['subject'] == subject]
        totals.append((subject, new_q, len(mine), sum(r['est_questions'] for r in mine)))
    for r in rows: r['status'] = 'todo'
    with open(HERE / 'worklist.csv', 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['file', 'subject', 'prompt', 'topic', 'part', 'count', 'concepts', 'est_questions', 'status'])
        w.writeheader(); w.writerows(rows)
    for t in totals: print('%-20s target %5d  files %4d  est %5d' % t)
    print('files', len(rows), 'est questions', sum(r['est_questions'] for r in rows))

main(sys.argv[1])
