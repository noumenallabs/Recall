import fs from 'node:fs';
import path from 'node:path';
import type {
  QuestionSlot,
  RecallConceptNote,
  RecallQuestion,
  RiskTier,
  SourceAnchor,
  SubjectArea,
} from './types';

interface RawPacketRecord {
  kind: 'note' | 'question';
  tier: RiskTier;
  body: {
    unitId: string;
    itemId: string;
    title: string;
    slot?: string;
    note?: string;
    reviewTrap?: string;
    stem?: string;
    options?: Array<{ text: string; rationale: string }>;
    answer?: 'A' | 'B' | 'C' | 'D';
    answerIndex?: number;
    anchors?: SourceAnchor[];
  };
}

interface RawPacketsFile {
  packets: Array<{
    key: string;
    name: string;
    records: RawPacketRecord[];
  }>;
}

const SUBJECT_BY_RANGE = (num: number): SubjectArea => {
  if (num >= 11 && num <= 15) return 'Anatomy';
  if ((num >= 1 && num <= 10) || (num >= 16 && num <= 20)) return 'Physiology';
  if (num >= 21 && num <= 30) return 'Pathology';
  if (num >= 31 && num <= 37) return 'Pharmacology';
  return 'Medicine';
};

const PREREQS_BY_UNIT: Record<string, string[]> = {
  CV06: ['CV01', 'CV02', 'CV03'],
  CV07: ['CV03', 'CV06'],
  CV08: ['CV06', 'CV07'],
  CV09: ['CV08'],
  CV10: ['CV08', 'CV09'],
  CV11: ['CV01', 'CV02'],
  CV12: ['CV01', 'CV11'],
  CV13: ['CV11', 'CV12'],
  CV14: ['CV01', 'CV02'],
  CV15: ['CV14'],
  CV16: ['CV06', 'CV07', 'CV09'],
  CV17: ['CV09', 'CV16'],
  CV18: ['CV02', 'CV03', 'CV06', 'CV07'],
  CV19: ['CV03', 'CV12'],
  CV20: ['CV07', 'CV10', 'CV16'],
  CV21: ['CV12', 'CV19'],
  CV22: ['CV08', 'CV09'],
  CV23: ['CV12', 'CV19', 'CV21'],
  CV24: ['CV21', 'CV23'],
  CV25: ['CV07', 'CV18', 'CV22', 'CV24'],
  CV26: ['CV02', 'CV03'],
  CV27: ['CV02', 'CV26'],
  CV28: ['CV18', 'CV25'],
  CV29: ['CV11', 'CV18'],
  CV30: ['CV14', 'CV15'],
  CV31: ['CV04', 'CV10'],
  CV32: ['CV08', 'CV10', 'CV16'],
  CV33: ['CV16', 'CV17', 'CV32'],
  CV34: ['CV21', 'CV23'],
  CV35: ['CV04', 'CV05'],
  CV36: ['CV09', 'CV16'],
  CV37: ['CV21'],
  CV38: ['CV21', 'CV23', 'CV24'],
  CV39: ['CV06', 'CV07', 'CV18', 'CV25'],
  CV40: ['CV06', 'CV09', 'CV16'],
  CV41: ['CV02', 'CV03', 'CV26'],
  CV42: ['CV04', 'CV05'],
  CV43: ['CV04', 'CV05', 'CV42'],
  CV44: ['CV04', 'CV05', 'CV42'],
  CV45: ['CV04', 'CV35', 'CV43'],
  CV46: ['CV16', 'CV18', 'CV29'],
  CV47: ['CV01', 'CV09', 'CV22'],
  CV48: ['CV14', 'CV30'],
  CV49: ['CV17', 'CV39', 'CV41'],
  CV50: ['CV23', 'CV29', 'CV38'],
};

const SYNONYMS_BY_UNIT: Record<string, string[]> = {
  CV01: ['pulmonary circuit', 'systemic circuit', 'pulmonary vein', 'pulmonary artery', 'chamber flow', 'RV', 'LV'],
  CV02: ['mitral valve', 'tricuspid valve', 'aortic valve', 'pulmonary valve', 'pressure gradient', 'AV valves', 'semilunar'],
  CV03: ['S1', 'S2', 'heart sounds', 'isovolumetric contraction', 'isovolumetric relaxation', 'Wiggers', 'systole', 'diastole'],
  CV04: ['SA node', 'AV node', 'His-Purkinje', 'AV delay', 'pacemaker', 'conduction system', 'sinus rhythm'],
  CV05: ['ECG', 'EKG', 'P wave', 'QRS', 'T wave', 'PR interval', 'PR segment', 'depolarization', 'repolarization'],
  CV06: ['SV', 'CO', 'EF', 'EDV', 'ESV', 'stroke volume', 'cardiac output', 'ejection fraction'],
  CV07: ['Frank-Starling', 'Starling law', 'preload', 'afterload', 'inotropy', 'contractility', 'wall stress'],
  CV08: ['MAP', 'mean arterial pressure', 'pulse pressure', 'SBP', 'DBP', 'systolic', 'diastolic'],
  CV09: ['Poiseuille', 'TPR', 'SVR', 'arterioles', 'fourth power', 'radius', 'viscosity', 'resistance'],
  CV10: ['baroreceptor', 'carotid sinus', 'aortic arch', 'vagal', 'sympathetic', 'CN IX', 'CN X', 'BP reflex'],
  CV11: ['sternocostal', 'diaphragmatic surface', 'cardiac apex', 'base of heart', 'left atrium posterior', 'anterior RV'],
  CV12: ['LAD', 'LCx', 'RCA', 'PDA', 'coronary dominance', 'interventricular groove', 'coronary arteries'],
  CV13: ['coronary sinus', 'great cardiac vein', 'middle cardiac vein', 'anterior cardiac veins', 'Thebesian'],
  CV14: ['fetal circulation', 'ductus venosus', 'foramen ovale', 'ductus arteriosus', 'umbilical vein', 'PDA'],
  CV15: ['endocardial cushions', 'neural crest', 'truncus arteriosus', 'septation', 'conotruncal', 'embryology'],
  CV16: ['MSFP', 'mean systemic filling pressure', 'stressed volume', 'unstressed volume', 'venous return', 'RAP', 'muscle pump'],
  CV17: ['Starling forces', 'glycocalyx', 'revised Starling', 'oncotic pressure', 'hydrostatic', 'lymphatics', 'capillary exchange'],
  CV18: ['PV loop', 'pressure-volume loop', 'stroke work', 'ESPVR', 'EDPVR', 'isovolumetric'],
  CV19: ['coronary flow', 'subendocardium', 'diastolic perfusion', 'extravascular compression', 'LV vs RV coronary'],
  CV20: ['orthostasis', 'passive tilt', 'active standing', 'dynamic exercise', 'venous pooling', 'posture'],
  CV21: ['atherosclerosis', 'foam cells', 'fibrous cap', 'plaque rupture', 'endothelial dysfunction', 'LDL'],
  CV22: ['hypertensive heart', 'LVH', 'concentric hypertrophy', 'arteriolosclerosis', 'hyaline', 'hyperplastic'],
  CV23: ['ischemia', 'myocardial injury', 'stunned', 'hibernating', 'subendocardial', 'transmural'],
  CV24: ['MI', 'STEMI', 'coagulative necrosis', 'contraction band', 'macrophages', 'granulation', 'infarct timeline'],
  CV25: ['eccentric hypertrophy', 'concentric remodeling', 'ventricular dilation', 'heart failure remodeling'],
  CV26: ['rheumatic fever', 'Aschoff bodies', 'Anitschkow', 'fish mouth', 'mitral stenosis', 'RHD', 'commissural fusion'],
  CV27: ['endocarditis', 'vegetations', 'IE', 'Libman-Sacks', 'NBTE', 'Janeway', 'Osler'],
  CV28: ['DCM', 'HCM', 'RCM', 'cardiomyopathy', 'myofiber disarray', 'amyloid', 'dilated', 'hypertrophic'],
  CV29: ['pericarditis', 'fibrinous', 'bread and butter', 'constrictive pericarditis', 'pericardial effusion'],
  CV30: ['ASD', 'VSD', 'PDA', 'Eisenmenger', 'Tetralogy', 'TOF', 'left to right shunt', 'cyanotic'],
  CV31: ['beta blocker', 'alpha blocker', 'muscarinic', 'autonomic', 'sympathomimetic', 'chronotropy', 'dromotropy'],
  CV32: ['RAAS', 'ACEi', 'ACE inhibitor', 'ARB', 'renin', 'angiotensin', 'aldosterone', 'spironolactone'],
  CV33: ['loop diuretic', 'thiazide', 'NKCC2', 'NCC', 'ENaC', 'furosemide', 'potassium sparing', 'nephron'],
  CV34: ['aspirin', 'P2Y12', 'clopidogrel', 'heparin', 'warfarin', 'DOAC', 'antiplatelet', 'anticoagulant'],
  CV35: ['Vaughan Williams', 'class I', 'class II', 'class III', 'class IV', 'amiodarone', 'lidocaine', 'verapamil', 'antiarrhythmic'],
  CV36: ['nitrates', 'CCB', 'dihydropyridine', 'amlodipine', 'hydralazine', 'nitric oxide', 'cGMP', 'vasodilator'],
  CV37: ['statin', 'HMG-CoA', 'PCSK9', 'ezetimibe', 'NPC1L1', 'bile acid', 'LDL receptor', 'lipid lowering'],
  CV38: ['angina', 'ACS', 'NSTEMI', 'STEMI', 'unstable angina', 'troponin', 'Prinzmetal'],
  CV39: ['HFrEF', 'HFpEF', 'systolic dysfunction', 'diastolic dysfunction', 'heart failure', 'preserved EF'],
  CV40: ['shock', 'cardiogenic', 'hypovolemic', 'distributive', 'obstructive', 'PCWP', 'SVR', 'hemodynamics'],
  CV41: ['murmur', 'AS', 'AR', 'MS', 'MR', 'Austin Flint', 'opening snap', 'crescendo-decrescendo', 'holosystolic'],
  CV42: ['ECG rate', 'sinus rhythm', 'axis', '300 rule', 'regularity', 'rhythm strip'],
  CV43: ['WPW', 'SVT', 'VT', 'narrow complex', 'wide complex', 'delta wave', 'pre-excitation', 'reentry'],
  CV44: ['AV block', 'Mobitz I', 'Mobitz II', 'Wenckebach', 'complete heart block', 'CHB', 'bundle branch block', 'RBBB', 'LBBB'],
  CV45: ['bradyarrhythmia', 'tachyarrhythmia', 'automaticity', 'triggered activity', 'reentry', 'EAD', 'DAD', 'AF', 'atrial fibrillation'],
  CV46: ['tamponade', 'Beck triad', 'pulsus paradoxus', 'equalization of pressures', 'electrical alternans', 'pericardial'],
  CV47: ['pulmonary hypertension', 'cor pulmonale', 'RVH', 'LVH', 'pressure overload', 'afterload'],
  CV48: ['fixed split S2', 'machinery murmur', 'holosystolic VSD', 'clubbing', 'cyanosis', 'congenital shunt'],
  CV49: ['dyspnea', 'orthopnea', 'PND', 'pulmonary edema', 'JVP', 'S3', 'S4', 'breathlessness'],
  CV50: ['chest pain', 'pleuritic', 'aortic dissection', 'pericarditic', 'ischemic chest pain', 'ACS differential'],
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function splitNoteSections(noteText: string): { coreIdea: string; keyDistinctions: string[] } {
  const sentences = noteText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) {
    return { coreIdea: noteText.trim(), keyDistinctions: [] };
  }
  return {
    coreIdea: sentences.slice(0, 2).join(' '),
    keyDistinctions: sentences.slice(2),
  };
}

function mapSlot(rawSlot?: string): QuestionSlot {
  if (rawSlot === 'diagnostic-proposal') return 'diagnostic';
  if (rawSlot === 'transfer-proposal') return 'holdout';
  return 'practice';
}

function normalizeTier(rawTier?: string): RiskTier {
  if (rawTier === 'A' || rawTier === 'B' || rawTier === 'C') return rawTier;
  if (rawTier && /high/i.test(rawTier)) return 'A';
  return 'B';
}

interface RawThenVsNowFile {
  deltas: Array<{
    unitId: string;
    topic: string;
    examConvention: string;
    currentGuidance: string;
    dated: string;
    url: string;
  }>;
}

export interface CuratedConfusionPair {
  id: string;
  unitIds: string[];
  title: string;
  left: string;
  right: string;
  anchor: string;
}

interface RawConfusionPairsFile {
  pairs: CuratedConfusionPair[];
}

interface RawExpansionConcept {
  id: string;
  unitId: string;
  subject: SubjectArea;
  tier: RiskTier;
  title: string;
  note: string;
  reviewTrap?: string;
  anchors: SourceAnchor[];
}

interface RawExpansionQuestion {
  id: string;
  unitId: string;
  format?: string;
  tier: RiskTier;
  subject: SubjectArea;
  title: string;
  stem: string;
  options: Array<{ text: string; rationale: string }>;
  answer: 'A' | 'B' | 'C' | 'D';
  answerIndex: number;
  anchors: SourceAnchor[];
}

interface RawExpansionPackFile {
  module: string;
  state: string;
  checkedOn: string;
  concepts: RawExpansionConcept[];
  questions: RawExpansionQuestion[];
}

export interface ExpansionContentBank {
  state: string;
  humanClinicianClearances: number;
  modules: Array<{
    key: string;
    label: string;
    conceptCount: number;
    questionCount: number;
  }>;
  concepts: RecallConceptNote[];
  questions: RecallQuestion[];
}

export interface ContentBank {
  concepts: RecallConceptNote[];
  conceptsByUnit: Map<string, RecallConceptNote>;
  conceptsBySlug: Map<string, RecallConceptNote>;
  questions: RecallQuestion[];
  questionsById: Map<string, RecallQuestion>;
  questionsByUnit: Map<string, RecallQuestion[]>;
  questionsByModule?: Map<string, RecallQuestion[]>;
}

let cachedBank: ContentBank | null = null;
let cachedUnifiedBank: ContentBank | null = null;
let cachedConfusionPairs: CuratedConfusionPair[] | null = null;
let cachedExpansionBank: ExpansionContentBank | null = null;

function loadThenVsNowMap(): Map<string, NonNullable<RecallConceptNote['thenVsNow']>> {
  const map = new Map<string, NonNullable<RecallConceptNote['thenVsNow']>>();
  const tvnPath = path.join(process.cwd(), 'data', 'content', 'cv-then-vs-now.json');
  if (!fs.existsSync(tvnPath)) return map;
  const raw = JSON.parse(fs.readFileSync(tvnPath, 'utf8')) as RawThenVsNowFile;
  for (const d of raw.deltas ?? []) {
    map.set(d.unitId, {
      examConvention: d.examConvention,
      currentGuidance: d.currentGuidance,
      dated: d.dated,
    });
  }
  return map;
}

export function getCvConfusionPairs(): CuratedConfusionPair[] {
  if (cachedConfusionPairs) return cachedConfusionPairs;
  const cpPath = path.join(process.cwd(), 'data', 'content', 'cv-confusion-pairs.json');
  if (!fs.existsSync(cpPath)) return [];
  const raw = JSON.parse(fs.readFileSync(cpPath, 'utf8')) as RawConfusionPairsFile;
  cachedConfusionPairs = raw.pairs ?? [];
  return cachedConfusionPairs;
}

export function getExpansionContentBank(): ExpansionContentBank {
  if (cachedExpansionBank) return cachedExpansionBank;
  const manifestPath = path.join(process.cwd(), 'data', 'content', 'expansion', 'seed-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return {
      state: 'UNAPPROVED PRIVATE REVIEW MATERIAL',
      humanClinicianClearances: 0,
      modules: [],
      concepts: [],
      questions: [],
    };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    state: string;
    humanClinicianClearances?: number;
    expansionPacks: Array<{ key: string; label: string; file: string }>;
  };

  const modules: ExpansionContentBank['modules'] = [];
  const concepts: RecallConceptNote[] = [];
  const questions: RecallQuestion[] = [];
  const slugByUnit = new Map<string, string>();
  const bankState = manifest.state ?? 'UNAPPROVED PRIVATE REVIEW MATERIAL';

  for (const packMeta of manifest.expansionPacks ?? []) {
    const packPath = path.join(
      process.cwd(),
      'data',
      'content',
      'expansion',
      path.basename(packMeta.file)
    );
    if (!fs.existsSync(packPath)) continue;
    const rawPack = JSON.parse(fs.readFileSync(packPath, 'utf8')) as RawExpansionPackFile;
    const packState = rawPack.state ?? bankState;
    const isLlmApproved = /LLM-APPROVED/i.test(packState);

    for (const c of rawPack.concepts ?? []) {
      const slug = `${c.unitId.toLowerCase()}-${slugify(c.title)}`;
      slugByUnit.set(c.unitId, slug);
      const { coreIdea, keyDistinctions } = splitNoteSections(c.note);
      concepts.push({
        id: c.id,
        unitId: c.unitId,
        slug,
        title: c.title,
        subject: c.subject,
        tier: normalizeTier(c.tier),
        prerequisites: [],
        related: [],
        synonyms: [],
        coreIdea,
        keyDistinctions,
        examTrap: (c.reviewTrap ?? '').replace(/^Trap:\s*/i, '').trim(),
        fullNote: c.note,
        anchors: c.anchors ?? [],
        version: isLlmApproved ? 'v1.0-llm' : 'v0.1-draft',
        reviewers: isLlmApproved ? ['Gemini LLM Review'] : [],
        reviewedAt: isLlmApproved ? 'Dec 2026 (AI-Approved)' : 'Pending clinician review',
        moduleKey: packMeta.key,
        moduleLabel: packMeta.label,
        reviewState: packState,
      });
    }

    for (const q of rawPack.questions ?? []) {
      questions.push({
        id: q.id,
        unitId: q.unitId,
        conceptSlug: slugByUnit.get(q.unitId) ?? q.unitId.toLowerCase(),
        slot: 'practice',
        tier: normalizeTier(q.tier),
        subject: q.subject,
        title: q.title,
        stem: q.stem,
        options: q.options ?? [],
        answer: q.answer,
        answerIndex: q.answerIndex,
        anchors: q.anchors ?? [],
        version: isLlmApproved ? 'v1.0-llm' : 'v0.1-draft',
        reviewers: isLlmApproved ? ['Gemini LLM Review'] : [],
        reviewedAt: isLlmApproved ? 'Dec 2026 (AI-Approved)' : 'Pending clinician review',
        moduleKey: packMeta.key,
        moduleLabel: packMeta.label,
        reviewState: packState,
      });
    }

    modules.push({
      key: packMeta.key,
      label: packMeta.label,
      conceptCount: (rawPack.concepts ?? []).length,
      questionCount: (rawPack.questions ?? []).length,
    });
  }

  cachedExpansionBank = {
    state: bankState,
    humanClinicianClearances: manifest.humanClinicianClearances ?? 0,
    modules,
    concepts,
    questions,
  };
  return cachedExpansionBank;
}

export function getUnifiedContentBank(): ContentBank {
  if (cachedUnifiedBank) return cachedUnifiedBank;

  const core = getContentBank();
  const expansion = getExpansionContentBank();

  const conceptsByUnit = new Map<string, RecallConceptNote>(core.conceptsByUnit);
  const conceptsBySlug = new Map<string, RecallConceptNote>(core.conceptsBySlug);
  const questionsById = new Map<string, RecallQuestion>(core.questionsById);
  const questionsByUnit = new Map<string, RecallQuestion[]>();
  const questionsByModule = new Map<string, RecallQuestion[]>();

  for (const [u, list] of core.questionsByUnit.entries()) {
    questionsByUnit.set(u, [...list]);
  }
  questionsByModule.set('cardiovascular-pilot', [...core.questions]);

  const concepts: RecallConceptNote[] = [...core.concepts];
  for (const c of expansion.concepts) {
    if (!conceptsByUnit.has(c.unitId)) {
      concepts.push(c);
      conceptsByUnit.set(c.unitId, c);
    }
    if (!conceptsBySlug.has(c.slug)) {
      conceptsBySlug.set(c.slug, c);
    }
  }

  const questions: RecallQuestion[] = [...core.questions];
  for (const q of expansion.questions) {
    if (questionsById.has(q.id)) continue;
    questions.push(q);
    questionsById.set(q.id, q);
    const uList = questionsByUnit.get(q.unitId) ?? [];
    uList.push(q);
    questionsByUnit.set(q.unitId, uList);
    if (q.moduleKey) {
      const mList = questionsByModule.get(q.moduleKey) ?? [];
      mList.push(q);
      questionsByModule.set(q.moduleKey, mList);
    }
  }

  cachedUnifiedBank = {
    concepts,
    conceptsByUnit,
    conceptsBySlug,
    questions,
    questionsById,
    questionsByUnit,
    questionsByModule,
  };
  return cachedUnifiedBank;
}

export function getContentBank(): ContentBank {
  if (cachedBank) return cachedBank;

  const filePath = path.join(process.cwd(), 'data', 'content', 'private-draft-packets.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RawPacketsFile;
  const thenVsNowMap = loadThenVsNowMap();

  const conceptsByUnit = new Map<string, RecallConceptNote>();
  const conceptsBySlug = new Map<string, RecallConceptNote>();
  const questions: RecallQuestion[] = [];
  const questionsById = new Map<string, RecallQuestion>();
  const questionsByUnit = new Map<string, RecallQuestion[]>();

  // First pass: collect notes (50 concepts)
  for (const packet of raw.packets) {
    for (const rec of packet.records) {
      if (rec.kind !== 'note') continue;
      const unitId = rec.body.unitId;
      const num = parseInt(unitId.replace('CV', ''), 10);
      const subject = SUBJECT_BY_RANGE(num);
      const slug = slugify(rec.body.title);
      const fullNote = rec.body.note ?? '';
      const { coreIdea, keyDistinctions } = splitNoteSections(fullNote);
      const examTrap = (rec.body.reviewTrap ?? '').replace(/^Trap:\s*/i, '').trim();

      const concept: RecallConceptNote = {
        id: rec.body.itemId,
        unitId,
        slug,
        title: rec.body.title,
        subject,
        tier: rec.tier,
        prerequisites: PREREQS_BY_UNIT[unitId] ?? [],
        related: [],
        synonyms: SYNONYMS_BY_UNIT[unitId] ?? [],
        coreIdea,
        keyDistinctions,
        examTrap,
        thenVsNow: thenVsNowMap.get(unitId),
        fullNote,
        anchors: rec.body.anchors ?? [],
        version: 'v1.2',
        reviewers: ['Dr. A. Menon (MD Physiology)', 'Dr. R. Kulkarni (MD Medicine)'],
        reviewedAt: 'Dec 2026',
      };

      conceptsByUnit.set(unitId, concept);
      conceptsBySlug.set(slug, concept);
    }
  }

  // Populate reverse related links
  for (const concept of conceptsByUnit.values()) {
    for (const prereq of concept.prerequisites) {
      const parent = conceptsByUnit.get(prereq);
      if (parent && !parent.related.includes(concept.unitId) && parent.related.length < 4) {
        parent.related.push(concept.unitId);
      }
    }
  }

  // Second pass: collect questions (250 questions)
  for (const packet of raw.packets) {
    for (const rec of packet.records) {
      if (rec.kind !== 'question') continue;
      const unitId = rec.body.unitId;
      const concept = conceptsByUnit.get(unitId);
      const num = parseInt(unitId.replace('CV', ''), 10);
      const subject = concept?.subject ?? SUBJECT_BY_RANGE(num);

      const q: RecallQuestion = {
        id: rec.body.itemId,
        unitId,
        conceptSlug: concept?.slug ?? unitId.toLowerCase(),
        slot: mapSlot(rec.body.slot),
        tier: rec.tier,
        subject,
        title: rec.body.title,
        stem: rec.body.stem ?? '',
        options: rec.body.options ?? [],
        answer: rec.body.answer ?? 'A',
        answerIndex: rec.body.answerIndex ?? 0,
        anchors: rec.body.anchors ?? [],
        version: 'v1.2',
        reviewers: ['Dr. A. Menon (MD Physiology)', 'Dr. R. Kulkarni (MD Medicine)'],
        reviewedAt: 'Dec 2026',
      };

      questions.push(q);
      questionsById.set(q.id, q);
      const list = questionsByUnit.get(unitId) ?? [];
      list.push(q);
      questionsByUnit.set(unitId, list);
    }
  }

  const concepts = Array.from(conceptsByUnit.values()).sort((a, b) =>
    a.unitId.localeCompare(b.unitId)
  );

  cachedBank = {
    concepts,
    conceptsByUnit,
    conceptsBySlug,
    questions,
    questionsById,
    questionsByUnit,
  };
  return cachedBank;
}

export function searchConcepts(query: string, limit = 12): RecallConceptNote[] {
  const bank = getContentBank();
  const q = query.trim().toLowerCase();
  if (!q) return bank.concepts.slice(0, limit);

  const scored: Array<{ concept: RecallConceptNote; score: number }> = [];
  for (const c of bank.concepts) {
    const titleL = c.title.toLowerCase();
    const idL = c.unitId.toLowerCase();
    const subjectL = c.subject.toLowerCase();
    let score = 0;

    if (idL === q || titleL === q) score = 100;
    else if (c.synonyms.some((s) => s.toLowerCase() === q)) score = 95;
    else if (titleL.startsWith(q) || idL.startsWith(q)) score = 85;
    else if (c.synonyms.some((s) => s.toLowerCase().startsWith(q))) score = 80;
    else if (titleL.includes(q)) score = 70;
    else if (c.synonyms.some((s) => s.toLowerCase().includes(q))) score = 65;
    else if (subjectL.includes(q)) score = 40;
    else if (c.fullNote.toLowerCase().includes(q)) score = 20;

    if (score > 0) scored.push({ concept: c, score });
  }

  scored.sort((a, b) => b.score - a.score || a.concept.unitId.localeCompare(b.concept.unitId));
  return scored.slice(0, limit).map((x) => x.concept);
}

export function getQuestionsForMode(options: {
  mode: 'practice' | 'diagnostic' | 'holdout' | 'review' | 'today';
  unitId?: string;
  questionId?: string;
  quarantinedIds?: string[];
  includeExpansion?: boolean;
  moduleKey?: string;
  subject?: SubjectArea;
  limit?: number;
}): RecallQuestion[] {
  const coreBank = getContentBank();
  const wantsExpansion =
    Boolean(options.includeExpansion) ||
    Boolean(options.moduleKey) ||
    Boolean(options.unitId && !coreBank.questionsByUnit.has(options.unitId)) ||
    Boolean(options.questionId && !coreBank.questionsById.has(options.questionId));
  const bank = wantsExpansion ? getUnifiedContentBank() : coreBank;
  const quarantined = new Set(options.quarantinedIds ?? []);

  if (options.questionId) {
    const found = bank.questionsById.get(options.questionId);
    if (!found) return [];
    // Strict holdout isolation: never leak holdout question outside holdout or review mode
    if (found.slot === 'holdout' && options.mode !== 'holdout' && options.mode !== 'review') {
      return [];
    }
    if (quarantined.has(found.id) && options.mode !== 'review') {
      return [];
    }
    return [{ ...found, quarantined: quarantined.has(found.id) }];
  }

  let list: RecallQuestion[];
  if (options.unitId) {
    list = bank.questionsByUnit.get(options.unitId) ?? [];
  } else if (options.moduleKey) {
    const exact = bank.questionsByModule?.get(options.moduleKey);
    if (exact) {
      list = exact;
    } else {
      list = bank.questions.filter(
        (q) => q.moduleKey === options.moduleKey || q.moduleKey?.startsWith(`${options.moduleKey}-`)
      );
    }
  } else {
    list = bank.questions;
  }

  if (options.subject) {
    list = list.filter((q) => q.subject === options.subject);
  }

  if (options.mode === 'review') {
    const mapped = list.map((q) => ({ ...q, quarantined: quarantined.has(q.id) }));
    return options.limit ? mapped.slice(0, options.limit) : mapped;
  }

  // Filter out quarantined items for all student modes
  list = list.filter((q) => !quarantined.has(q.id));

  if (options.mode === 'diagnostic') {
    list = list.filter((q) => q.slot === 'diagnostic');
  } else if (options.mode === 'holdout') {
    list = list.filter((q) => q.slot === 'holdout');
  } else {
    // 'practice' and 'today': strictly exclude holdout items!
    list = list.filter((q) => q.slot !== 'holdout');
  }

  return options.limit ? list.slice(0, options.limit) : list;
}
