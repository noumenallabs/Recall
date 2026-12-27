// Released Recall questions used on screen, copied from the live release on 14 Dec 2026
// (traps.published). Stems, options, rationales and keys are exactly as released.
import type { Graded, QuizItem } from "../../../lib/traps";

export type SampleQuestion = QuizItem & {
  code: string;
  answerIndex: number;
  rationales: string[];
  sources: { label: string; url: string }[];
};

const q = (
  x: Omit<
    SampleQuestion,
    "selectionKind" | "reviewedAt" | "reviewBasis" | "options" | "rationales"
  > & { options: { text: string; rationale: string }[] },
): SampleQuestion => ({
  ...x,
  options: x.options.map((o) => o.text),
  rationales: x.options.map((o) => o.rationale),
  selectionKind: "single",
  reviewedAt: null,
  reviewBasis: "ai",
});

export const THORACIC_DUCT = q({
  code: "AN05-Q1",
  itemId: "6963137e-f208-4d92-84f9-8706a7e4eca1",
  versionId: "86814443-404f-46b3-bcfa-7ec7927e9a13",
  conceptId: "ANA-diaphragm-openings-and-thoracic-duct",
  title: "Thoracic duct injury level and chylothorax side",
  subject: "Anatomy",
  stem: "Following an esophagectomy with inadvertent thoracic duct laceration at the T8 vertebral level, which pleural space accumulates milky chylous fluid?",
  answerIndex: 2,
  options: [
    {
      text: "Left pleural cavity",
      rationale:
        "Left chylothorax follows injury above T5 after the duct crosses midline.",
    },
    {
      text: "Pericardial cavity exclusively",
      rationale:
        "The thoracic duct courses in the posterior mediastinum behind the pericardium.",
    },
    {
      text: "Right pleural cavity",
      rationale:
        "Below T5, the thoracic duct ascends on the right side of the vertebral column, causing a right chylothorax.",
    },
    {
      text: "Bilateral apical bullae",
      rationale:
        "Chyle tracks into the ipsilateral pleural space depending on the T5 crossover.",
    },
  ],
  sources: [
    {
      url: "https://www.ncbi.nlm.nih.gov/books/NBK513227/",
      label: "StatPearls · Thoracic Duct",
    },
  ],
});

export const LYMPH_DRAINAGE = q({
  code: "W01-AN-015",
  itemId: "b81de89c-54fc-4e2b-8da3-5774782bdcf8",
  versionId: "041440f8-412d-4067-b88c-bbdbc45c4433",
  conceptId: "ANA-diaphragm-openings-and-thoracic-duct",
  title: "Thorax: terminal lymphatic drainage",
  subject: "Anatomy",
  stem: "A tracer enters lymphatic channels in the right foot in a diagram of typical adult drainage. At which venous junction does the major drainage pathway return it to the bloodstream?",
  answerIndex: 0,
  options: [
    {
      text: "Left internal jugular–left subclavian junction",
      rationale:
        "The thoracic duct conveys lymph from both lower limbs to the usual left venous angle.",
    },
    {
      text: "Right internal jugular–right subclavian junction",
      rationale:
        "This angle usually receives right upper quadrant lymph, not lower-limb lymph.",
    },
    {
      text: "Left internal jugular–left external jugular junction",
      rationale:
        "The classical venous angle is formed with the subclavian vein, not the external jugular vein.",
    },
    {
      text: "Right internal jugular–right external jugular junction",
      rationale:
        "Neither the side nor the veins in this pair give the usual thoracic duct termination.",
    },
  ],
  sources: [
    {
      url: "https://www.ncbi.nlm.nih.gov/sites/books/NBK513227/",
      label: "Anatomy, Thorax, Thoracic Duct",
    },
  ],
});

export const ORS = q({
  code: "PD09-Q2",
  itemId: "0f0ceb62-bca2-409b-8f8e-f56a629801e5",
  versionId: "52bcf621-9999-4cdc-98ba-1ed01970e9a5",
  conceptId: "PED-awd",
  title: "WHO low-osmolarity ORS composition",
  subject: "Pediatrics",
  stem: "What are the total osmolarity and sodium concentration of standard WHO low-osmolarity oral rehydration solution (ORS)?",
  answerIndex: 3,
  options: [
    {
      text: "311 mOsm/L; sodium 90 mEq/L",
      rationale: "Older pre-2002 high-osmolarity WHO ORS formulation.",
    },
    {
      text: "308 mOsm/L; sodium 154 mEq/L",
      rationale: "Composition of IV 0.9% normal saline.",
    },
    {
      text: "180 mOsm/L; sodium 45 mEq/L",
      rationale: "Understates WHO low-osmolarity sodium and total osmolarity.",
    },
    {
      text: "245 mOsm/L; sodium 75 mEq/L",
      rationale:
        "Low-osmolarity ORS (Na 75, K 20, Cl 65, citrate 10, glucose 75 = 245 mOsm/L) cuts stool output and vomiting.",
    },
  ],
  sources: [
    {
      url: "https://www.who.int/news-room/fact-sheets/detail/diarrhoeal-disease",
      label: "WHO · Diarrhoeal Disease",
    },
  ],
});

export const HELIUM = q({
  code: "W05-PY-0200",
  itemId: "2a5015e5-092d-40e4-abd1-73ea2aacf10f",
  versionId: "02373b52-1dfb-4d4e-98b8-d7e799e43a87",
  conceptId: "PHY-high-altitude",
  title: "High-altitude & diving physiology",
  subject: "Physiology",
  stem: "At the same high ambient pressure, which property of helium helps explain its lower narcotic effect compared with nitrogen?",
  answerIndex: 3,
  options: [
    {
      text: "It directly increases hemoglobin oxygen affinity",
      rationale: "Helium does not appreciably bind hemoglobin.",
    },
    {
      text: "It blocks oxygen toxicity at any oxygen partial pressure",
      rationale:
        "Helium does not eliminate oxygen toxicity; oxygen partial pressure remains a separate factor.",
    },
    {
      text: "It has higher gas density than nitrogen",
      rationale:
        "Helium is less dense than nitrogen; this is relevant to work of breathing rather than directly identifying narcotic potency.",
    },
    {
      text: "It has lower narcotic potency at comparable partial pressures",
      rationale:
        "Helium is less narcotic than nitrogen under corresponding hyperbaric conditions; the effect need not be reduced to one molecular mechanism.",
    },
  ],
  sources: [
    {
      url: "https://www.ncbi.nlm.nih.gov/books/NBK493150/",
      label: "StatPearls: Diving at Altitude",
    },
  ],
});

export const SPHERULES = q({
  code: "W05-MI-0932",
  itemId: "afedef92-58d9-4fa4-8726-6b06005da042",
  versionId: "a241a881-4593-4845-a1d5-e5439137e363",
  conceptId: "MIC-dimorphic",
  title: "Dimorphic fungi",
  subject: "Microbiology",
  stem: "Which fungus characteristically appears as thick-walled spherules containing endospores on human tissue histopathology?",
  answerIndex: 3,
  options: [
    {
      text: "Histoplasma capsulatum intracellular yeast cells",
      rationale:
        "Histoplasma appears as small budding yeast, often within macrophages.",
    },
    {
      text: "Blastomyces dermatitidis pulmonary pathogen",
      rationale:
        "Blastomyces classically shows thick-walled broad-based budding yeast in tissue.",
    },
    {
      text: "Paracoccidioides brasiliensis tissue yeast",
      rationale:
        "Paracoccidioides can appear as a large yeast with multiple buds.",
    },
    {
      text: "Coccidioides immitis and Coccidioides posadasii",
      rationale:
        "Coccidioides species classically appear as spherules containing endospores in tissue.",
    },
  ],
  sources: [
    {
      url: "https://www.ncbi.nlm.nih.gov/books/NBK8125/",
      label: "NCBI Bookshelf Introduction to Mycology",
    },
  ],
});

export const VANCOMYCIN = q({
  code: "W5D314",
  itemId: "c2f9671e-6f01-48b0-ab9d-434b980f0386",
  versionId: "914aba21-735c-492c-a0d7-ec2f2772fa5b",
  conceptId: "PHA-vancomycin",
  title: "Oral Vancomycin Indication",
  subject: "Pharmacology",
  stem: "Why is oral vancomycin effective for severe Clostridioides difficile colitis yet completely useless for systemic MRSA bacteremia?",
  answerIndex: 0,
  options: [
    {
      text: "Poorly absorbed orally yielding high colonic lumen levels",
      rationale:
        "Vancomycin is a large hydrophilic glycopeptide with virtually zero oral absorption, achieving high local gut concentrations for C. difficile while failing to enter plasma.",
    },
    {
      text: "Completely cleared by first-pass hepatic CYP3A4",
      rationale:
        "Vancomycin is not absorbed across the gut wall into the portal circulation.",
    },
    {
      text: "Inactivated by gastric hydrochloric acid rapidly",
      rationale: "Vancomycin survives gastric acid intact to reach the colon.",
    },
    {
      text: "Requires colonic bacterial enzymes for activation",
      rationale:
        "Vancomycin is active as administered without bacterial prodrug cleavage.",
    },
  ],
  sources: [
    {
      url: "https://www.who.int/groups/expert-committee-on-selection-and-use-of-essential-medicines/essential-medicines-lists",
      label: "WHO Model List of Essential Medicines (24th List)",
    },
  ],
});

export const PSEUDOMONAS = q({
  code: "W05-ME-0195",
  itemId: "b598a8a8-80e1-412c-a761-984f4cd6bb5a",
  versionId: "3a06b3d9-d014-486e-9143-36df42c7de4f",
  conceptId: "MED-community-acquired-pneumonia",
  title: "Atypical & Severe CAP Pathogens",
  subject: "Medicine",
  stem: "Which listed beta-lactam pair has expected activity against susceptible Pseudomonas aeruginosa isolates?",
  answerIndex: 2,
  options: [
    {
      text: "Ceftriaxone",
      rationale: "Ceftriaxone is not a standard antipseudomonal cephalosporin.",
    },
    {
      text: "Ertapenem",
      rationale: "Ertapenem does not provide useful antipseudomonal activity.",
    },
    {
      text: "Cefepime or piperacillin–tazobactam",
      rationale:
        "Both are antipseudomonal beta-lactams, but individual isolates may be resistant.",
    },
    {
      text: "Ampicillin–sulbactam",
      rationale: "This combination is not antipseudomonal.",
    },
  ],
  sources: [
    {
      url: "https://www.ncbi.nlm.nih.gov/books/NBK430749/",
      label: "StatPearls: Community-Acquired Pneumonia",
    },
  ],
});

export const GLUT = q({
  code: "W5B320",
  itemId: "f915fdba-6e30-4284-880d-552fe72f8c81",
  versionId: "e78c1c08-6b02-4c2e-af19-af379bc61147",
  conceptId: "BIO-glut-transporters",
  title:
    "Insulin-Independent vs Insulin-Dependent Glucose Uptake (GLUT1–GLUT4)",
  subject: "Biochemistry",
  stem: "Which tissues rely on insulin-dependent GLUT4 for glucose uptake, versus insulin-independent GLUT1/GLUT3 or GLUT2?",
  answerIndex: 3,
  options: [
    {
      text: "GLUT4: brain and erythrocytes; GLUT2: skeletal muscle and adipocytes",
      rationale:
        "Brain and RBCs must take up glucose continuously independent of insulin via high-affinity GLUT1/GLUT3.",
    },
    {
      text: "GLUT4: intestinal brush border; GLUT5: cardiac myocytes",
      rationale: "SGLT1 and GLUT5 are on the intestinal brush border.",
    },
    {
      text: "GLUT4: hepatocytes and renal tubules; GLUT1: adipose tissue only",
      rationale:
        "Hepatocytes express bidirectional low-affinity GLUT2, not GLUT4.",
    },
    {
      text: "GLUT4: skeletal muscle, cardiac muscle, adipose; GLUT1/3: brain/RBCs; GLUT2: liver/beta cells",
      rationale:
        "Only striated muscle and adipose tissue depend on insulin-regulated GLUT4; brain, RBCs, liver and beta cells are insulin-independent.",
    },
  ],
  sources: [
    {
      url: "https://www.ncbi.nlm.nih.gov/books/NBK430685/",
      label: "StatPearls Physiology",
    },
  ],
});

export const ALL_QUESTIONS = [
  THORACIC_DUCT,
  LYMPH_DRAINAGE,
  ORS,
  HELIUM,
  SPHERULES,
  VANCOMYCIN,
  PSEUDOMONAS,
  GLUT,
];

export const asQuiz = ({
  code: _c,
  answerIndex: _a,
  rationales: _r,
  sources: _s,
  ...item
}: SampleQuestion) => item;

export const grade = (
  question: SampleQuestion,
  selected: number[],
  cleared = false,
  dueOn: string | null = null,
): Graded => {
  const correct = selected.length === 1 && selected[0] === question.answerIndex;
  return {
    correct,
    versionId: question.versionId,
    answerIndex: question.answerIndex,
    answerIndices: [question.answerIndex],
    dueOn,
    options: question.options.map((text, i) => ({
      text,
      rationale: question.rationales[i],
    })),
    cleared: cleared && correct,
    conceptId: question.conceptId,
    sources: question.sources,
    optionShares: null,
    findings: [],
  };
};
