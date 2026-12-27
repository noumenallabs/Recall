/**
 * Curated client-side dataset of exam-standard normal laboratory reference ranges
 * (USMLE / NEET-PG / INI-CET standard adult values) in both Conventional and SI units.
 * Strictly client-side with zero network requests for offline PWA support.
 */

/**
 * @typedef {'electrolytes-abg' | 'serum-chemistry' | 'hematology' | 'coagulation' | 'urine' | 'csf'} LabPanelId
 *
 * @typedef {{
 *   id: LabPanelId;
 *   label: string;
 * }} LabPanelMeta
 *
 * @typedef {{
 *   range: string;
 *   unit: string;
 * }} LabMeasurement
 *
 * @typedef {{
 *   id: string;
 *   panel: LabPanelId;
 *   name: string;
 *   aliases: readonly string[];
 *   conventional: LabMeasurement;
 *   si: LabMeasurement;
 * }} LabValueEntry
 */

/** @type {readonly LabPanelMeta[]} */
export const LAB_PANELS = [
  { id: "electrolytes-abg", label: "Electrolytes & ABG" },
  { id: "serum-chemistry", label: "Serum Chemistry" },
  { id: "hematology", label: "Hematology" },
  { id: "coagulation", label: "Coagulation" },
  { id: "urine", label: "Urine" },
  { id: "csf", label: "CSF" },
];

/** @type {readonly LabValueEntry[]} */
export const LAB_VALUES = [
  // Electrolytes & ABG
  {
    id: "sodium",
    panel: "electrolytes-abg",
    name: "Sodium",
    aliases: ["Na", "Na+"],
    conventional: { range: "136–145", unit: "mEq/L" },
    si: { range: "136–145", unit: "mmol/L" },
  },
  {
    id: "potassium",
    panel: "electrolytes-abg",
    name: "Potassium",
    aliases: ["K", "K+"],
    conventional: { range: "3.5–5.0", unit: "mEq/L" },
    si: { range: "3.5–5.0", unit: "mmol/L" },
  },
  {
    id: "chloride",
    panel: "electrolytes-abg",
    name: "Chloride",
    aliases: ["Cl", "Cl-"],
    conventional: { range: "98–106", unit: "mEq/L" },
    si: { range: "98–106", unit: "mmol/L" },
  },
  {
    id: "bicarbonate",
    panel: "electrolytes-abg",
    name: "Bicarbonate",
    aliases: ["HCO3", "HCO3-", "bicarb", "CO2"],
    conventional: { range: "22–28", unit: "mEq/L" },
    si: { range: "22–28", unit: "mmol/L" },
  },
  {
    id: "anion-gap",
    panel: "electrolytes-abg",
    name: "Anion gap",
    aliases: ["AG"],
    conventional: { range: "8–12", unit: "mEq/L" },
    si: { range: "8–12", unit: "mmol/L" },
  },
  {
    id: "arterial-ph",
    panel: "electrolytes-abg",
    name: "Arterial pH",
    aliases: ["pH", "ABG"],
    conventional: { range: "7.35–7.45", unit: "" },
    si: { range: "7.35–7.45", unit: "" },
  },
  {
    id: "paco2",
    panel: "electrolytes-abg",
    name: "Arterial PaCO2",
    aliases: ["PaCO2", "pCO2", "ABG"],
    conventional: { range: "35–45", unit: "mm Hg" },
    si: { range: "4.7–6.0", unit: "kPa" },
  },
  {
    id: "pao2",
    panel: "electrolytes-abg",
    name: "Arterial PaO2",
    aliases: ["PaO2", "pO2", "ABG"],
    conventional: { range: "75–100", unit: "mm Hg" },
    si: { range: "10.0–13.3", unit: "kPa" },
  },
  {
    id: "lactate",
    panel: "electrolytes-abg",
    name: "Lactate (venous)",
    aliases: ["lactic acid"],
    conventional: { range: "4.5–19.8", unit: "mg/dL" },
    si: { range: "0.5–2.2", unit: "mmol/L" },
  },

  // Serum Chemistry
  {
    id: "albumin",
    panel: "serum-chemistry",
    name: "Albumin",
    aliases: ["Alb"],
    conventional: { range: "3.5–5.0", unit: "g/dL" },
    si: { range: "35–50", unit: "g/L" },
  },
  {
    id: "creatinine",
    panel: "serum-chemistry",
    name: "Creatinine",
    aliases: ["Cr", "SCr"],
    conventional: { range: "0.7–1.3", unit: "mg/dL" },
    si: { range: "62–115", unit: "µmol/L" },
  },
  {
    id: "bun",
    panel: "serum-chemistry",
    name: "Urea nitrogen (BUN)",
    aliases: ["BUN", "urea"],
    conventional: { range: "7–20", unit: "mg/dL" },
    si: { range: "2.5–7.1", unit: "mmol/L" },
  },
  {
    id: "calcium-total",
    panel: "serum-chemistry",
    name: "Calcium (total)",
    aliases: ["Ca", "Ca2+"],
    conventional: { range: "8.4–10.2", unit: "mg/dL" },
    si: { range: "2.10–2.55", unit: "mmol/L" },
  },
  {
    id: "calcium-ionized",
    panel: "serum-chemistry",
    name: "Calcium (ionized)",
    aliases: ["iCa", "Ca2+"],
    conventional: { range: "4.6–5.3", unit: "mg/dL" },
    si: { range: "1.15–1.32", unit: "mmol/L" },
  },
  {
    id: "magnesium",
    panel: "serum-chemistry",
    name: "Magnesium",
    aliases: ["Mg", "Mg2+"],
    conventional: { range: "1.5–2.0", unit: "mEq/L" },
    si: { range: "0.75–1.0", unit: "mmol/L" },
  },
  {
    id: "phosphate",
    panel: "serum-chemistry",
    name: "Phosphate (inorganic)",
    aliases: ["PO4", "phosphorus", "Pi"],
    conventional: { range: "3.0–4.5", unit: "mg/dL" },
    si: { range: "0.97–1.45", unit: "mmol/L" },
  },
  {
    id: "glucose-fasting",
    panel: "serum-chemistry",
    name: "Glucose (fasting)",
    aliases: ["FBS", "BG", "blood sugar"],
    conventional: { range: "70–99", unit: "mg/dL" },
    si: { range: "3.9–5.5", unit: "mmol/L" },
  },
  {
    id: "osmolality-serum",
    panel: "serum-chemistry",
    name: "Serum osmolality",
    aliases: ["Osm", "Posm"],
    conventional: { range: "275–295", unit: "mOsm/kg" },
    si: { range: "275–295", unit: "mmol/kg" },
  },
  {
    id: "total-protein",
    panel: "serum-chemistry",
    name: "Total protein",
    aliases: ["TP"],
    conventional: { range: "6.0–7.8", unit: "g/dL" },
    si: { range: "60–78", unit: "g/L" },
  },
  {
    id: "bilirubin-total",
    panel: "serum-chemistry",
    name: "Bilirubin (total)",
    aliases: ["TBil", "bili", "LFT"],
    conventional: { range: "0.1–1.0", unit: "mg/dL" },
    si: { range: "1.7–17.1", unit: "µmol/L" },
  },
  {
    id: "bilirubin-direct",
    panel: "serum-chemistry",
    name: "Bilirubin (direct)",
    aliases: ["DBil", "conjugated", "LFT"],
    conventional: { range: "0.0–0.3", unit: "mg/dL" },
    si: { range: "0.0–5.1", unit: "µmol/L" },
  },
  {
    id: "ast",
    panel: "serum-chemistry",
    name: "AST (SGOT)",
    aliases: ["AST", "SGOT", "LFT"],
    conventional: { range: "12–38", unit: "U/L" },
    si: { range: "0.20–0.63", unit: "µkat/L" },
  },
  {
    id: "alt",
    panel: "serum-chemistry",
    name: "ALT (SGPT)",
    aliases: ["ALT", "SGPT", "LFT"],
    conventional: { range: "10–40", unit: "U/L" },
    si: { range: "0.17–0.67", unit: "µkat/L" },
  },
  {
    id: "alp",
    panel: "serum-chemistry",
    name: "Alkaline phosphatase",
    aliases: ["ALP", "Alk Phos", "LFT"],
    conventional: { range: "25–100", unit: "U/L" },
    si: { range: "0.42–1.67", unit: "µkat/L" },
  },
  {
    id: "amylase",
    panel: "serum-chemistry",
    name: "Amylase",
    aliases: ["Amy"],
    conventional: { range: "25–125", unit: "U/L" },
    si: { range: "0.42–2.08", unit: "µkat/L" },
  },
  {
    id: "lipase",
    panel: "serum-chemistry",
    name: "Lipase",
    aliases: ["Lip"],
    conventional: { range: "13–60", unit: "U/L" },
    si: { range: "0.22–1.00", unit: "µkat/L" },
  },
  {
    id: "tsh",
    panel: "serum-chemistry",
    name: "TSH",
    aliases: ["thyroid stimulating hormone", "TFT"],
    conventional: { range: "0.5–5.0", unit: "µU/mL" },
    si: { range: "0.5–5.0", unit: "mIU/L" },
  },
  {
    id: "free-t4",
    panel: "serum-chemistry",
    name: "Free T4 (thyroxine)",
    aliases: ["FT4", "T4", "TFT"],
    conventional: { range: "0.9–1.7", unit: "ng/dL" },
    si: { range: "11.6–21.9", unit: "pmol/L" },
  },
  {
    id: "pth",
    panel: "serum-chemistry",
    name: "Parathyroid hormone",
    aliases: ["PTH", "iPTH"],
    conventional: { range: "10–65", unit: "pg/mL" },
    si: { range: "1.1–6.9", unit: "pmol/L" },
  },
  {
    id: "hba1c",
    panel: "serum-chemistry",
    name: "Hemoglobin A1c",
    aliases: ["HbA1c", "A1c"],
    conventional: { range: "<5.7", unit: "%" },
    si: { range: "<39", unit: "mmol/mol" },
  },
  {
    id: "uric-acid",
    panel: "serum-chemistry",
    name: "Uric acid",
    aliases: ["urate"],
    conventional: { range: "3.0–8.2", unit: "mg/dL" },
    si: { range: "178–488", unit: "µmol/L" },
  },

  // Hematology
  {
    id: "hemoglobin",
    panel: "hematology",
    name: "Hemoglobin",
    aliases: ["Hb", "Hgb", "CBC"],
    conventional: { range: "M 13.5–17.5 / F 12.0–16.0", unit: "g/dL" },
    si: { range: "M 135–175 / F 120–160", unit: "g/L" },
  },
  {
    id: "hematocrit",
    panel: "hematology",
    name: "Hematocrit",
    aliases: ["Hct", "PCV", "CBC"],
    conventional: { range: "M 41–53 / F 36–46", unit: "%" },
    si: { range: "M 0.41–0.53 / F 0.36–0.46", unit: "L/L" },
  },
  {
    id: "wbc",
    panel: "hematology",
    name: "Leukocyte count (WBC)",
    aliases: ["WBC", "TLC", "CBC"],
    conventional: { range: "4,500–11,000", unit: "/mm³" },
    si: { range: "4.5–11.0", unit: "×10⁹/L" },
  },
  {
    id: "platelets",
    panel: "hematology",
    name: "Platelet count",
    aliases: ["Plt", "CBC"],
    conventional: { range: "150,000–400,000", unit: "/mm³" },
    si: { range: "150–400", unit: "×10⁹/L" },
  },
  {
    id: "mcv",
    panel: "hematology",
    name: "Mean corpuscular volume",
    aliases: ["MCV", "CBC"],
    conventional: { range: "80–100", unit: "µm³" },
    si: { range: "80–100", unit: "fL" },
  },
  {
    id: "mchc",
    panel: "hematology",
    name: "MCHC",
    aliases: ["MCHC", "CBC"],
    conventional: { range: "31–36", unit: "g/dL" },
    si: { range: "310–360", unit: "g/L" },
  },
  {
    id: "reticulocytes",
    panel: "hematology",
    name: "Reticulocyte count",
    aliases: ["retic", "retics"],
    conventional: { range: "0.5–1.5", unit: "%" },
    si: { range: "0.005–0.015", unit: "fraction" },
  },
  {
    id: "ferritin",
    panel: "hematology",
    name: "Ferritin",
    aliases: ["iron studies"],
    conventional: { range: "M 20–250 / F 10–120", unit: "ng/mL" },
    si: { range: "M 20–250 / F 10–120", unit: "µg/L" },
  },
  {
    id: "iron",
    panel: "hematology",
    name: "Serum iron",
    aliases: ["Fe", "iron studies"],
    conventional: { range: "M 65–175 / F 50–170", unit: "µg/dL" },
    si: { range: "M 11.6–31.3 / F 9.0–30.4", unit: "µmol/L" },
  },
  {
    id: "tibc",
    panel: "hematology",
    name: "Total iron-binding capacity",
    aliases: ["TIBC", "iron studies"],
    conventional: { range: "250–400", unit: "µg/dL" },
    si: { range: "45–72", unit: "µmol/L" },
  },
  {
    id: "esr",
    panel: "hematology",
    name: "ESR (Westergren)",
    aliases: ["ESR", "sed rate"],
    conventional: { range: "M 0–15 / F 0–20", unit: "mm/h" },
    si: { range: "M 0–15 / F 0–20", unit: "mm/h" },
  },

  // Coagulation
  {
    id: "pt",
    panel: "coagulation",
    name: "Prothrombin time (PT)",
    aliases: ["PT", "coags"],
    conventional: { range: "11–15", unit: "sec" },
    si: { range: "11–15", unit: "s" },
  },
  {
    id: "inr",
    panel: "coagulation",
    name: "INR",
    aliases: ["INR", "coags"],
    conventional: { range: "0.8–1.1", unit: "" },
    si: { range: "0.8–1.1", unit: "" },
  },
  {
    id: "aptt",
    panel: "coagulation",
    name: "Activated PTT (aPTT)",
    aliases: ["aPTT", "PTT", "coags"],
    conventional: { range: "25–40", unit: "sec" },
    si: { range: "25–40", unit: "s" },
  },
  {
    id: "fibrinogen",
    panel: "coagulation",
    name: "Fibrinogen",
    aliases: ["factor I", "coags"],
    conventional: { range: "200–400", unit: "mg/dL" },
    si: { range: "2.0–4.0", unit: "g/L" },
  },
  {
    id: "d-dimer",
    panel: "coagulation",
    name: "D-dimer",
    aliases: ["ddimer", "coags"],
    conventional: { range: "<500", unit: "ng/mL" },
    si: { range: "<0.5", unit: "mg/L FEU" },
  },
  {
    id: "bleeding-time",
    panel: "coagulation",
    name: "Bleeding time (Ivy)",
    aliases: ["BT", "coags"],
    conventional: { range: "2–7", unit: "min" },
    si: { range: "2–7", unit: "min" },
  },

  // Urine
  {
    id: "urine-sg",
    panel: "urine",
    name: "Urine specific gravity",
    aliases: ["SG", "USG", "urinalysis"],
    conventional: { range: "1.003–1.030", unit: "" },
    si: { range: "1.003–1.030", unit: "" },
  },
  {
    id: "urine-ph",
    panel: "urine",
    name: "Urine pH",
    aliases: ["UpH", "urinalysis"],
    conventional: { range: "4.5–8.0", unit: "" },
    si: { range: "4.5–8.0", unit: "" },
  },
  {
    id: "urine-osmolality",
    panel: "urine",
    name: "Urine osmolality",
    aliases: ["Uosm", "urinalysis"],
    conventional: { range: "50–1,200", unit: "mOsm/kg" },
    si: { range: "50–1,200", unit: "mmol/kg" },
  },
  {
    id: "urine-sodium",
    panel: "urine",
    name: "Urine sodium (random)",
    aliases: ["UNa", "UNa+"],
    conventional: { range: "20–40", unit: "mEq/L" },
    si: { range: "20–40", unit: "mmol/L" },
  },
  {
    id: "urine-protein",
    panel: "urine",
    name: "Urine protein (24-hr)",
    aliases: ["proteinuria"],
    conventional: { range: "<150", unit: "mg/24h" },
    si: { range: "<0.15", unit: "g/24h" },
  },

  // CSF
  {
    id: "csf-pressure",
    panel: "csf",
    name: "CSF opening pressure",
    aliases: ["LP", "ICP", "lumbar puncture"],
    conventional: { range: "70–180", unit: "mm H₂O" },
    si: { range: "0.7–1.8", unit: "kPa" },
  },
  {
    id: "csf-glucose",
    panel: "csf",
    name: "CSF glucose",
    aliases: ["LP", "CSF sugar"],
    conventional: { range: "40–70", unit: "mg/dL" },
    si: { range: "2.2–3.9", unit: "mmol/L" },
  },
  {
    id: "csf-protein",
    panel: "csf",
    name: "CSF protein",
    aliases: ["LP"],
    conventional: { range: "15–45", unit: "mg/dL" },
    si: { range: "0.15–0.45", unit: "g/L" },
  },
  {
    id: "csf-wbc",
    panel: "csf",
    name: "CSF WBC count",
    aliases: ["CSF cells", "LP"],
    conventional: { range: "0–5", unit: "/mm³" },
    si: { range: "0–5", unit: "×10⁶/L" },
  },
  {
    id: "csf-rbc",
    panel: "csf",
    name: "CSF RBC count",
    aliases: ["LP"],
    conventional: { range: "0", unit: "/mm³" },
    si: { range: "0", unit: "×10⁶/L" },
  },
];

/**
 * Normalizes a lab search string by lowercasing and trimming.
 * Also strips trailing charge signs (+ / -) for tolerant abbreviation lookup.
 * @param {string} value
 * @returns {string}
 */
function normalizeToken(value) {
  return value
    .toLowerCase()
    .replace(/[+\-−]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const PANEL_LABELS = new Map(
  LAB_PANELS.map((p) => [p.id, p.label.toLowerCase()]),
);

const INDEXED_LABS = LAB_VALUES.map((entry) => {
  const rawTerms = [
    entry.name,
    ...entry.aliases,
    PANEL_LABELS.get(entry.panel) ?? "",
  ].map((t) => t.toLowerCase());
  const strippedTerms = rawTerms.map(normalizeToken);
  return { entry, rawTerms, strippedTerms };
});

/**
 * Filters lab values by case-insensitive query across lab name, aliases, and panel title.
 * @param {string} query
 * @returns {LabValueEntry[]}
 */
export function filterLabValues(query) {
  const trimmed = (query ?? "").trim().toLowerCase();
  if (!trimmed) return [...LAB_VALUES];
  const stripped = normalizeToken(trimmed);

  /** @type {LabValueEntry[]} */
  const matches = [];
  for (const item of INDEXED_LABS) {
    const matched =
      item.rawTerms.some((term) => term.includes(trimmed)) ||
      (stripped.length > 0 &&
        item.strippedTerms.some((term) => term.includes(stripped)));
    if (matched) matches.push(item.entry);
  }
  return matches;
}

/**
 * Groups a list of lab entries into ordered non-empty panel sections.
 * @param {readonly LabValueEntry[]} entries
 * @returns {Array<{id: LabPanelId; label: string; items: LabValueEntry[]}>}
 */
export function groupLabValuesByPanel(entries) {
  /** @type {Map<LabPanelId, LabValueEntry[]>} */
  const buckets = new Map();
  for (const entry of entries) {
    const list = buckets.get(entry.panel);
    if (list) list.push(entry);
    else buckets.set(entry.panel, [entry]);
  }
  const result = [];
  for (const panel of LAB_PANELS) {
    const items = buckets.get(panel.id);
    if (items && items.length > 0) {
      result.push({ id: panel.id, label: panel.label, items });
    }
  }
  return result;
}
