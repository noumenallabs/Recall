export const checkedOn = "2026-12-06";
const pmc = "https://pmc.ncbi.nlm.nih.gov/articles/";
export const evidence = {
  plaque: {
    label: "Libby · Inflammation across the atherosclerotic plaque life cycle",
    url: pmc + "PMC8783385/",
    locator: "Fig. 1 and text on initiation, fibrous cap, rupture and erosion",
  },
  nhlbi: {
    label: "NIH/NHLBI · What is atherosclerosis?",
    url: "https://www.nhlbi.nih.gov/health/atherosclerosis",
    locator: "Plaque in the arterial wall and resulting complications",
  },
  load: {
    label: "Devereux et al. · Hemodynamic load and hypertensive LV hypertrophy",
    url: "https://pubmed.ncbi.nlm.nih.gov/6217738/",
    locator:
      "Human observations with wall stress, relative wall thickness and concentric geometry",
  },
  stress: {
    label: "CV Physiology · Cardiac afterload",
    url: "https://cvphysiology.com/cardiac-function/cf008",
    locator:
      "Laplace approximation and qualitative effects of thickness at fixed pressure and radius",
  },
  geometry: {
    label: "Ganau et al. · Patterns of LV geometry in hypertension",
    url: "https://pubmed.ncbi.nlm.nih.gov/1534335/",
    locator:
      "Abstract; distinguishes mass and relative wall thickness; do not use cutoffs",
  },
  udmi: {
    label: "ESC/ACC/AHA/WHF · Fourth Universal Definition of MI",
    url: "https://doi.org/10.1093/eurheartj/ehy462",
    locator:
      "Fig. 2 and sections 4 and 5; terminology only, no numerical thresholds",
  },
  acs: {
    label: "ESC 2023 Acute Coronary Syndromes Guidelines",
    url: "https://academic.oup.com/ehjacc/article/13/1/55/7280662",
    locator:
      "Definitions: ischaemia, myocardial injury and MI; not algorithms or treatment",
  },
  pathology: {
    label: "AECVP · Diagnosis of myocardial infarction at autopsy",
    url: pmc + "PMC7028821/",
    locator:
      "Histologic parameters of tissue damage and repair; overlapping stages, no precise age assignment",
  },
  heal: {
    label: "Frangogiannis · Healing myocardial infarcts",
    url: "https://pubmed.ncbi.nlm.nih.gov/16842199/",
    locator: "Abstract; inflammatory clearance, granulation tissue and scar",
  },
  remodel: {
    label: "AHA · Mechanisms of post-infarct LV remodeling",
    url: pmc + "PMC2504336/",
    locator:
      "Mechanisms 1–3: infarct expansion, remodeling near infarct and remote hypertrophy",
  },
  serial: {
    label: "Circulation · Serial echo study of human post-infarct remodeling",
    url: "https://pubmed.ncbi.nlm.nih.gov/9209943/",
    locator:
      "Abstract; both infarct expansion and lengthening of non-infarct segment",
  },
  who: {
    label: "WHO · Rheumatic heart disease",
    url: "https://www.who.int/en/news-room/fact-sheets/detail/rheumatic-heart-disease",
    locator: "Overview; postinfectious immune injury and valve scarring",
  },
  whf: {
    label: "World Heart Federation · 2023 rheumatic heart disease guidelines",
    url: "https://www.nature.com/articles/s41569-023-00940-9.pdf#page=9",
    locator: "Page 9; mitral leaflet/chordal/commissural changes only",
  },
  veg: {
    label: "Holland et al. · Infective endocarditis",
    url: pmc + "PMC5240923/",
    locator:
      "Mechanisms/pathophysiology, Fig. 2; matrix, bloodstream attachment and vegetation",
  },
  endo: {
    label: "ESC 2023 Endocarditis Guidelines",
    url: "https://academic.oup.com/eurheartj/article/44/39/3948/7243107",
    locator:
      "Embolic dissemination and locally destructive complications, not diagnostic or treatment rules",
  },
  cm: {
    label: "ESC 2023 Cardiomyopathy Guidelines",
    url: "https://academic.oup.com/eurheartj/article/44/37/3503/7246608",
    locator: "§3 Cardiomyopathy phenotypes; morphology and function only",
  },
  cm2: {
    label: "ESC 365 · Cardiomyopathy phenotype-based classification",
    url: "https://esc365.escardio.org/journal/76617",
    locator:
      "Morphological and functional phenotype groups; no threshold or case diagnosis",
  },
  peri: {
    label: "ESC 2025 Myocarditis and Pericarditis Guidelines",
    url: "https://academic.oup.com/eurheartj/article/46/40/3952/8234483",
    locator:
      "Pericarditis, effusion, tamponade and constrictive mechanics; not clinical guidance",
  },
  anatomy: {
    label: "OpenStax A&P 2e · §19.1 Heart anatomy",
    url: "https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy",
    locator: "Membranes, layers and lubricating pericardial space",
  },
  achd: {
    label:
      "ACC/AHA/HRS/ISACHD/SCAI · 2025 Adult Congenital Heart Disease Guideline",
    url: "https://doi.org/10.1161/CIR.0000000000001402",
    locator:
      "Sections on ventricular septal defects and Eisenmenger syndrome; direction and Qp:Qs, no management thresholds",
  },
  congenital: {
    label:
      "Merck Manual Professional · Congenital cardiovascular anomaly overview",
    url: "https://www.merckmanuals.com/professional/pediatrics/congenital-cardiovascular-anomalies/overview-of-congenital-cardiovascular-anomalies",
    locator:
      "Left-to-right shunts, right-to-left shunts, and effects on pulmonary blood flow",
  },
};
const q = (stem, correct, ...distractors) => ({
  stem,
  choices: [correct, ...distractors],
});
export const concepts = [
  [
    "CV21",
    "Atherosclerotic plaque and thrombosis",
    ["plaque", "nhlbi"],
    `Atherosclerosis begins in the arterial wall, not as a free clot drifting inside the lumen. Retained lipoproteins and inflammatory responses can promote entry of immune cells into the intima. Cells that accumulate lipid can acquire a foamy appearance, giving early lesions one of their characteristic microscopic patterns. An advanced plaque can contain a lipid-rich core with an overlying fibrous cap. This distinction matters because a plaque and the thrombus that forms on it are different structures. Cap rupture exposes material inside the plaque to circulating blood and can trigger a superimposed thrombus. In superficial plaque erosion, a thrombus can develop on a damaged surface without an obvious cap rupture. Gradual narrowing and sudden thrombosis therefore describe distinct changes, though both can affect the same artery. The shape or percent narrowing of a drawing cannot by itself establish which process occurred. Identify the chronic wall lesion before describing what happened at the blood-facing surface.`,
    "Trap: A cap rupture is one mechanism of plaque thrombosis, not a required feature of every event.",
    [
      q(
        "Which arterial compartment contains the early atherosclerotic lesion in a teaching section?",
        [
          "Intima",
          "This is the inner wall compartment in which the lesion forms.",
        ],
        [
          "Outer adventitia alone",
          "The lesion does not begin as an isolated outer-wall deposit.",
        ],
        [
          "Free arterial lumen only",
          "Free luminal material would not describe the initial wall plaque.",
        ],
        ["An adjacent vein", "The question concerns an arterial lesion."],
      ),
      q(
        "Which feature best accounts for the foamy appearance of a foam cell within a plaque?",
        [
          "Accumulated intracellular lipid",
          "Lipid accumulation gives these cells their characteristic appearance.",
        ],
        [
          "Replacement of its cytoplasm by collagen fibres",
          "Collagen is part of the surrounding matrix, not what defines a foam cell.",
        ],
        [
          "Retention of an intact arterial valve",
          "This is not a cellular property.",
        ],
        [
          "Entrapment of platelets in a pure fibrin clot",
          "This describes thrombus composition rather than a lipid-laden cell.",
        ],
      ),
      q(
        "What separates a plaque’s lipid-rich core from circulating blood in the simplified advanced-lesion model?",
        ["Fibrous cap", "The cap overlies the core at the luminal side."],
        [
          "External elastic layer alone",
          "The external arterial layers are further from the lumen.",
        ],
        ["A venous valve leaflet", "The plaque is in an arterial wall."],
        [
          "An unattached luminal thrombus",
          "A clot is a possible complication, not the pre-existing core covering.",
        ],
      ),
      q(
        "A section shows a thrombus adherent to an injured plaque surface, but the cap has no demonstrable break. Which mechanism remains compatible?",
        [
          "Superficial plaque erosion",
          "Thrombosis can follow surface injury without visible cap rupture.",
        ],
        [
          "Cap rupture as a mandated finding",
          "The finding described explicitly lacks evidence for rupture.",
        ],
        [
          "A thrombus unrelated to any wall structure by definition",
          "The clot is stated to be adherent to the injured plaque.",
        ],
        [
          "Fixed narrowing without any acute surface event",
          "The attached thrombus is direct evidence of an additional process.",
        ],
      ),
      q(
        "Two specimens have similar chronic narrowing. One shows a cap break and a new overlying clot. What distinguishes that specimen?",
        [
          "Thrombosis superimposed on a chronic plaque",
          "The new luminal clot is a second lesion arising on the pre-existing wall disease.",
        ],
        [
          "Greater chronic narrowing by definition",
          "The starting degree of narrowing was similar.",
        ],
        [
          "Exclusive lipid accumulation in a vein",
          "Neither the site nor the new event matches.",
        ],
        [
          "Only a thicker fibrous cap with no surface complication",
          "A cap break and clot are surface complications.",
        ],
      ),
    ],
  ],
  [
    "CV22",
    "Hypertensive left ventricular remodeling",
    ["load", "geometry", "stress"],
    `The ventricle responds to repeated loading over time, not simply to the number printed on a single blood pressure reading. Persistent systemic pressure load tends to raise the load the left ventricle must overcome. One possible geometric response is an increase in wall thickness relative to cavity size. Greater thickness can partly offset the increase in wall stress in a simplified model. Compare geometry with mass: a high relative wall thickness with increased mass describes concentric hypertrophy, whereas a high relative wall thickness without increased mass can be called concentric remodeling. These are descriptions rather than diagnoses of a cause. Hypertension does not force every heart into the same pattern, and an arterial pressure value does not reveal wall thickness or mass. Because pump performance and ventricular structure measure different things, apparently preserved ejection does not establish normal geometry. When reading a model diagram, first identify whether the comparison concerns a stronger pressure load, a different shape or a change in the total ventricular mass.`,
    "Trap: Relative thickness and total ventricular mass answer different questions.",
    [
      q(
        "Which ventricle directly ejects against systemic arterial pressure in a normally connected heart?",
        ["Left ventricle", "It ejects into the aorta."],
        [
          "Right ventricle",
          "It ejects into the pulmonary arterial circulation.",
        ],
        [
          "Both ventricles into the same artery",
          "They have separate outflows.",
        ],
        [
          "Neither ventricle",
          "The left ventricle supplies the systemic arterial outflow.",
        ],
      ),
      q(
        "Which description best fits concentric hypertrophy in the supplied geometric comparison?",
        [
          "Higher relative wall thickness and increased ventricular mass",
          "Both dimensions meet the stated structural description.",
        ],
        [
          "Higher relative wall thickness and mass not increased",
          "This can represent concentric remodeling instead.",
        ],
        [
          "Lower relative wall thickness with increased cavity size only",
          "This does not identify a concentric wall pattern.",
        ],
        [
          "Normal mass and normal relative wall thickness",
          "Neither measure meets the description.",
        ],
      ),
      q(
        "Two model ventricles have mass within a defined reference band. One also has relative wall thickness above its reference band. Which geometric descriptor fits that model?",
        [
          "Concentric remodeling",
          "Thickness relative to cavity size differs without increased mass.",
        ],
        [
          "Concentric hypertrophy solely from relative thickness",
          "Increased mass is also needed for that term in this comparison.",
        ],
        [
          "Normal geometry solely from normal mass",
          "Mass alone does not describe wall-to-cavity proportion.",
        ],
        [
          "A change in ejection fraction by definition",
          "The comparison gives geometry and mass, not ejection volumes.",
        ],
      ),
      q(
        "In an idealised ventricular wall-stress model, pressure and chamber radius stay fixed while wall thickness increases. What direction of effect is expected?",
        [
          "Wall stress falls",
          "A thicker wall distributes the pressure load over more tissue at fixed geometry otherwise.",
        ],
        [
          "Wall stress must increase",
          "That reverses the expected thickness contribution under these assumptions.",
        ],
        [
          "Wall stress must be unchanged",
          "Thickness is an input to the simplified relationship.",
        ],
        [
          "Wall stress becomes equal to ejection fraction",
          "These are different physical quantities.",
        ],
      ),
      q(
        "An observational dataset contains only one resting arterial pressure and the ejection fraction per subject. Why can it not distinguish concentric hypertrophy from concentric remodeling?",
        [
          "Neither relative wall thickness nor ventricular mass was measured",
          "The structural distinctions cannot be inferred from pressure and ejection alone.",
        ],
        [
          "Resting pressure alone determines the ventricular geometric descriptor",
          "The same pressure need not correspond to the same geometry.",
        ],
        [
          "Ejection fraction directly gives wall mass",
          "It is calculated from changes in chamber volume, not muscle mass.",
        ],
        [
          "Both terms describe the exact same geometric state",
          "They differ in whether ventricular mass is increased.",
        ],
      ),
    ],
  ],
  [
    "CV23",
    "Myocardial ischaemia, injury and infarction",
    ["udmi", "acs"],
    `Myocardial ischaemia means myocardial oxygen supply is insufficient for demand. It describes a process, not a test result. A brief mismatch can be reversible and need not meet a definition of myocardial infarction. Myocardial injury is a different label, assessed clinically using cardiac troponin in the chosen definition. A changing pattern helps distinguish acute injury from a persistently elevated value, but that change does not by itself identify the mechanism. Infarction, in the clinical sense used here, requires evidence of acute injury together with evidence supporting acute myocardial ischaemia. Other processes can injure myocardium without meeting that second requirement. Conversely, just identifying a supply-demand mismatch does not establish that injury occurred. To read a fictional case, put each observation in the right column: process, evidence of injury, and evidence about cause. Keep these distinctions separate before adding a label. This topic deliberately omits assay cutoffs, timing algorithms and treatment so that the examples teach terminology without turning a short stem into clinical instructions.`,
    "Trap: A changing troponin result reflects a pattern of injury when relevant criteria are met; it does not alone establish infarction.",
    [
      q(
        "Supply is briefly lower than myocardial oxygen demand, with no established injury. Which mechanism is described by this observation?",
        [
          "Myocardial ischaemia",
          "The stated mismatch defines the physiological process.",
        ],
        [
          "Established myocardial infarction",
          "There is no evidence of acute injury in the stem.",
        ],
        [
          "Chronic myocardial injury by definition",
          "No injury marker pattern has been supplied.",
        ],
        [
          "Plaque rupture proven by demand alone",
          "The imbalance does not identify a coronary plaque event.",
        ],
      ),
      q(
        "Which combination best distinguishes acute myocardial infarction from acute injury without proven ischaemia in this teaching model?",
        [
          "Acute myocardial injury plus evidence of acute ischaemia",
          "Both features are required for the distinction being taught.",
        ],
        [
          "Any established chronic injury without ischaemic evidence",
          "This lacks the acute pattern and ischaemia evidence.",
        ],
        [
          "A transient oxygen mismatch without evidence of injury",
          "That can describe ischaemia but is not enough for infarction.",
        ],
        [
          "A single anatomical plaque finding regardless of myocardial evidence",
          "A plaque alone does not establish acute myocardial injury.",
        ],
      ),
      q(
        "A data exercise specifies a persistently raised troponin result without a meaningful rise or fall. Which descriptor fits the stated biomarker pattern best?",
        [
          "Chronic rather than acute myocardial injury pattern",
          "A persistently elevated pattern points toward the chronic category in the model.",
        ],
        [
          "An acute rise-and-fall pattern",
          "The measurements were stated to lack important change.",
        ],
        [
          "Proof of acute coronary thrombosis",
          "This pattern does not establish the underlying cause.",
        ],
        [
          "Absence of myocardial injury by definition",
          "Elevation meeting the injury criterion is explicitly present.",
        ],
      ),
      q(
        "Two examples both meet criteria for acute myocardial injury, but only one has evidence of acute ischaemia. Which observation separates the two classifications?",
        [
          "Evidence supporting acute ischaemia",
          "The injury itself is shared; evidence of its ischaemic context separates them.",
        ],
        [
          "That a cardiac biomarker was measured",
          "Both injury examples already use that information.",
        ],
        [
          "That the injury was acute",
          "The examples are both stated to be acute.",
        ],
        [
          "That both have the same estimated oxygen demand",
          "That alone would not prove ischaemia.",
        ],
      ),
      q(
        "A teaching chart explicitly meets the biomarker criteria for acute injury and provides no information about ischaemia. What is the strongest supported conclusion?",
        [
          "Acute myocardial injury; the record is insufficient to establish infarction",
          "The trend addresses injury without establishing its ischaemic context.",
        ],
        [
          "Acute myocardial infarction from plaque rupture is confirmed",
          "Neither infarction criteria nor the stated mechanism are established.",
        ],
        [
          "An acute ischaemic cause is ruled out",
          "Missing evidence cannot by itself exclude the cause.",
        ],
        [
          "Chronic myocardial injury only",
          "The stated change is an acute injury pattern in the model.",
        ],
      ),
    ],
  ],
  [
    "CV24",
    "Myocardial infarct healing pathology",
    ["pathology", "heal"],
    `A myocardial infarct is a tissue injury that evolves after the initial loss of viable cells. In the classic non-reperfused example, coagulative necrosis alters the muscle cells before a mature reparative response can be seen. An early inflammatory infiltrate may include neutrophils. Macrophages participate in clearing necrotic tissue and help coordinate the transition toward repair. Granulation tissue describes active repair with new capillaries, fibroblastic cells and early matrix rather than the final scar. As healing advances, collagen becomes more prominent and the mature scar has fewer cells and less newly forming vascular tissue than the active granulation stage. These phases overlap spatially and in time. The margin and centre of the same infarct need not look identical, and the appearance can be changed by reperfusion and other circumstances. Use the ordering to interpret a descriptive observation, not to assign a precise time of injury based on one microscopic field. The teaching sequence does not substitute for a pathology assessment.`,
    "Trap: A repair stage is an approximate phase, not a clock.",
    [
      q(
        "Which necrosis pattern is classically described in ordinary ischaemic myocardial infarction?",
        [
          "Coagulative necrosis",
          "This is the characteristic early tissue pattern in the standard model.",
        ],
        [
          "Liquefactive necrosis as the routine initial pattern",
          "That is not the classic primary necrotic pattern in myocardium.",
        ],
        [
          "Fat necrosis as the defining change",
          "The structure being injured is cardiac muscle.",
        ],
        [
          "Caseous necrosis as the defining change",
          "This does not describe the typical ischaemic myocardial lesion.",
        ],
      ),
      q(
        "Which inflammatory cell is particularly associated with clearance of necrotic tissue during repair?",
        [
          "Macrophage",
          "Macrophages phagocytose damaged tissue and coordinate repair.",
        ],
        ["Mature erythrocyte", "It does not phagocytose dead myocardium."],
        [
          "Platelet as the main phagocyte",
          "Platelets participate in clotting rather than being the main debris-clearing cells.",
        ],
        [
          "Cardiac fibroblast as the main inflammatory phagocyte",
          "Fibroblasts mainly support matrix production and repair.",
        ],
      ),
      q(
        "Which combination best characterizes granulation tissue in a healing infarct?",
        [
          "New capillaries and active fibroblastic repair",
          "Vascular ingrowth and matrix production identify active repair.",
        ],
        [
          "A mature, densely collagenous and relatively hypocellular scar only",
          "This is a later endpoint.",
        ],
        [
          "Fully regenerated normal contractile fibres",
          "Scar repair does not simply replace lost muscle with normal myocytes.",
        ],
        [
          "Early necrotic fibres without vascular or fibroblastic response",
          "This lacks the defining repair features.",
        ],
      ),
      q(
        "Which tissue feature favours a mature infarct scar over active granulation tissue?",
        [
          "Dense collagen and relatively sparse cells",
          "The mature scar is less cellular than tissue in active repair.",
        ],
        [
          "Extensive capillary sprouting with loose early matrix",
          "That points toward granulation tissue.",
        ],
        [
          "Only a fresh inflammatory infiltrate in recently injured muscle",
          "That reflects an earlier inflammatory phase.",
        ],
        [
          "Debris clearance without any evident matrix deposition",
          "That is not the usual appearance of a mature scar.",
        ],
      ),
      q(
        "One field from the edge shows capillary ingrowth; a field from the centre still contains necrotic fibres. What interpretation fits best?",
        [
          "Different stages can coexist within the same infarct",
          "Repair can progress unevenly, so adjacent findings are not inconsistent.",
        ],
        [
          "One field must be from a different person",
          "The differing findings can naturally coexist.",
        ],
        [
          "Either field alone determines a precise onset time",
          "Location and phase overlap prevent that inference.",
        ],
        [
          "Granulation tissue rules out necrosis in every other region",
          "Repair at one site does not resolve all tissue injury at once.",
        ],
      ),
    ],
  ],
  [
    "CV25",
    "Structural remodeling after infarction",
    ["remodel", "serial", "heal"],
    `Healing of an infarct and remodeling of the ventricle are related but not synonymous. In the injured segment, a mature scar replaces areas of lost functional myocardium. At the chamber level, the infarcted region can stretch and thin, a change called infarct expansion in this lesson. Expansion refers to altered geometry and does not by itself mean newly dead cells have extended the boundary of the infarct. Adjacent and remote areas also experience altered loading and can change their shape or thickness. As these local and global changes accumulate, the ventricular cavity can enlarge even though the index event occurred in one region. The amount and direction of change vary, so it is not correct to assume that every scar is accompanied by the same chamber shape or degree of pump impairment. A sequence of images can help describe remodeling when compared with a baseline. For a teaching case, state which region changed and which property changed before interpreting what the structural change means.`,
    "Trap: The region can stretch and thin without evidence that the zone of new necrosis has grown.",
    [
      q(
        "What does infarct expansion describe in this topic?",
        [
          "Stretching and thinning of the affected wall segment",
          "Expansion is a geometric change in the existing injured region.",
        ],
        [
          "New necrosis being proven in remote tissue",
          "That would be a different claim requiring different evidence.",
        ],
        [
          "Reappearance of normal muscle throughout the scar",
          "Expansion does not mean normal contractile tissue has regrown.",
        ],
        [
          "Transient changes in heart rate only",
          "The term concerns structure, not pace alone.",
        ],
      ),
      q(
        "Which finding illustrates remodeling beyond a scarred segment?",
        [
          "A change in wall thickness in surviving remote myocardium",
          "Remote viable regions can structurally adapt to altered load.",
        ],
        [
          "One transient rise in heart rate without structural measurement",
          "This records a functional change, not chamber remodeling.",
        ],
        [
          "A single unchanged scar image",
          "This alone does not show change in a region outside the scar.",
        ],
        [
          "A repeat measurement of unchanged aortic pressure only",
          "This gives no observation of myocardial structure.",
        ],
      ),
      q(
        "Which observation best distinguishes tissue healing from a chamber-level structural change?",
        [
          "Collagen replaces lost tissue, while cavity shape changes on serial imaging",
          "The first describes local repair and the second describes geometry over time.",
        ],
        [
          "Both are identical to a fixed ejection fraction",
          "Ejection fraction does not define either observation.",
        ],
        [
          "Only the cavity can form scar, while the tissue changes its rate",
          "Scar is a tissue-level finding, not a cavity itself.",
        ],
        [
          "One term refers only to electrical activation",
          "Both concepts as used here are structural or reparative.",
        ],
      ),
      q(
        "After a known infarct, serial images show enlargement of the cavity. Which interpretation is consistent with human remodeling evidence?",
        [
          "Both infarct-region and surviving segments may contribute",
          "Regional changes can contribute together to the global increase.",
        ],
        [
          "Only scarred tissue can change its geometry",
          "Non-infarct segments can also change.",
        ],
        [
          "The enlargement proves the original injury is still occurring",
          "Geometry may progress after the index injury.",
        ],
        [
          "Enlargement implies no change in wall mechanics",
          "Changes in geometry can change the mechanical load.",
        ],
      ),
      q(
        "An experimental comparison shows the same area of nonviable tissue at two times but a larger, thinner affected wall segment later. Which result follows most directly?",
        [
          "Geometric infarct expansion is supported without proving extension of necrosis",
          "The structural change is demonstrated while the measured nonviable area is unchanged.",
        ],
        [
          "A new infarct in a remote vascular territory is confirmed",
          "The observations do not identify remote injury.",
        ],
        [
          "The damaged segment has fully regenerated",
          "Unchanged nonviable area argues against that conclusion.",
        ],
        [
          "No structural change occurred because the nonviable area is unchanged",
          "Thickness and shape can change independently of the measured nonviable area.",
        ],
      ),
    ],
  ],
  [
    "CV26",
    "Rheumatic valve pathology",
    ["who", "whf"],
    `Rheumatic heart disease illustrates how an injury triggered elsewhere can lead to chronic valve changes. Group A streptococcal infection may be followed by an immune-mediated inflammatory episode that affects the heart. Chronic valve disease reflects healing and scarring after such inflammation, sometimes after repeated episodes. It does not mean the chronic lesion is an actively colonised valve. The mitral valve is often involved in the classic teaching example. Thickened leaflet tissue, shortened or fused chordae, and fusion at the commissures can restrict the way the leaflet edges move. Failure to open fully narrows the effective passage during filling, while impaired closure can allow backward flow. A valve may have more than one functional problem. The anatomy lesson separates leaflet motion from cause: a thickened leaflet alone does not prove rheumatic disease, and the overall structural pattern matters. This note describes remodeling and its mechanical consequences, not a method for screening, assigning a diagnosis or choosing therapy.`,
    "Trap: Chronic immune-mediated valve scarring is distinct from a current valve infection.",
    [
      q(
        "Which process links an earlier group A streptococcal infection to later rheumatic valve scarring?",
        [
          "Immune-mediated inflammation followed by repair",
          "The inflammatory host response can damage the valves and lead to scarring.",
        ],
        [
          "Chronic active colonisation of the leaflet as the defining pathway",
          "That describes an infectious process rather than the postinfectious mechanism.",
        ],
        [
          "A primary congenital absence of every leaflet",
          "This explanation would not follow an acquired inflammatory episode.",
        ],
        [
          "Lipid deposition in the coronary artery as the sole cause",
          "Plaque is a separate mechanism and location.",
        ],
      ),
      q(
        "What are the commissures in this valve anatomy context?",
        [
          "Regions where adjacent leaflet edges meet",
          "Fusion there can restrict how the valve opens.",
        ],
        [
          "Coronary arterial origins above the valve",
          "Arterial openings are different structures.",
        ],
        [
          "Papillary muscles anchoring chordae",
          "The muscular anchors are not the commissural junctions.",
        ],
        [
          "Atrial walls receiving pulmonary veins",
          "Those are chamber walls rather than leaflet junctions.",
        ],
      ),
      q(
        "Which paired findings most directly represent a tethered, restricted mitral valve in an illustrative rheumatic specimen?",
        [
          "Fused commissures and shortened chordae",
          "Both changes can limit leaflet excursion.",
        ],
        [
          "Wide mobility and no chordal change",
          "This does not support restricted movement.",
        ],
        [
          "An isolated aortic intimal plaque and normal mitral motion",
          "The lesion is in an artery rather than the mitral apparatus.",
        ],
        [
          "A normal commissure with normal opening and closure",
          "The paired normal findings do not represent restriction.",
        ],
      ),
      q(
        "A model mitral valve cannot open widely but seals normally when the ventricle contracts. Which functional change follows from the stated limitation?",
        [
          "Obstruction to forward filling across the mitral orifice",
          "Restricted opening impedes flow from the atrium to the ventricle.",
        ],
        [
          "Backward leakage during closure is established",
          "Closure was stated to be competent.",
        ],
        [
          "Isolated obstruction of the aortic outflow",
          "The impaired opening belongs to the mitral valve.",
        ],
        [
          "Increased forward mitral orifice area",
          "Restriction decreases, rather than increases, the opening area.",
        ],
      ),
      q(
        "Two scarred mitral models have similarly thick leaflets. One also has fused commissures and short fused chordae, and the other does not. Why document those extra findings?",
        [
          "They add structural information that thickness alone does not provide",
          "The distribution of changes helps characterise restriction and contextualise the lesion.",
        ],
        [
          "They prove current bacterial growth on the valve",
          "The structural observations do not demonstrate infection.",
        ],
        [
          "They establish the exact number of inflammatory episodes",
          "Morphology alone does not count prior episodes.",
        ],
        [
          "They make the direction and severity of flow predictable without examining motion",
          "Actual valve motion and flow still matter.",
        ],
      ),
    ],
  ],
  [
    "CV27",
    "Infective endocarditis pathology",
    ["veg", "endo"],
    `Infective endocarditis affects the inner cardiac surface and commonly involves a valve. On a susceptible surface, circulating microorganisms may attach and become embedded within a mass containing platelets and fibrin. This infected mass is termed a vegetation. Some organisms can infect an apparently uninjured surface, so prior damage is one route rather than a universal requirement. Two consequences are easy to confuse. Local tissue destruction can interfere with leaflet coaptation or extend into nearby structures. Embolization happens when a fragment breaks away and travels downstream with the blood. The arterial circuit reached by a left-sided valve differs from that reached by a right-sided valve in a normally connected heart. A valve mass need not always be infectious; sterile masses can share some structural components and must not be labelled infectious on appearance alone. This lesson uses simplified specimens and flow diagrams to distinguish formation, local damage and spread without simulating clinical diagnosis or management.`,
    "Trap: A vegetation is a lesion; not every mass of fibrin on a valve is evidence of microbial infection.",
    [
      q(
        "Which components typically form the matrix surrounding microorganisms in an infective vegetation?",
        [
          "Platelets and fibrin",
          "They form the clot-like scaffold that can contain the organisms.",
        ],
        [
          "Necrotic lipid core and a collagen cap",
          "This better describes an advanced arterial plaque.",
        ],
        [
          "Organised collagen and fused chordae",
          "These are patterns of chronic valve scarring, not the vegetation matrix.",
        ],
        [
          "Calcific nodules within intact leaflet tissue",
          "Calcification can be a valve finding but is not the characteristic infected scaffold.",
        ],
      ),
      q(
        "Which finding illustrates local destruction rather than a fragment travelling in the bloodstream?",
        [
          "A perforation in the involved leaflet",
          "It reflects injury to the tissue at the infected valve.",
        ],
        [
          "A vegetation fragment in a distal systemic artery",
          "This is a downstream embolic event.",
        ],
        [
          "A fragment lodging in a pulmonary arterial branch",
          "This is embolization rather than leaflet injury.",
        ],
        [
          "A new vegetation without a demonstrated breach of the leaflet",
          "A mass on the leaflet does not by itself demonstrate tissue destruction.",
        ],
      ),
      q(
        "In a normally connected heart, an embolic fragment leaving the tricuspid valve is first carried toward which vascular bed?",
        [
          "Pulmonary circulation",
          "Right ventricular outflow leads to the pulmonary arteries.",
        ],
        [
          "Coronary circulation via the aorta",
          "That requires reaching left ventricular outflow.",
        ],
        [
          "Brain through a carotid artery directly",
          "Those arteries originate in the systemic circuit.",
        ],
        [
          "Liver via the portal vein directly",
          "The route described does not join the portal vein.",
        ],
      ),
      q(
        "An artificial model shows leaflet tissue loss after local involvement. Which valve consequence can this mechanical change produce?",
        [
          "Failure of a competent seal and backward flow",
          "A defect in the leaflet can interrupt coaptation.",
        ],
        [
          "Restoration of the intact leaflet seal by definition",
          "Tissue loss does not create an intact seal.",
        ],
        [
          "An obligatory increase in forward orifice area without leakage",
          "A defect can permit leakage even if opening area is unchanged.",
        ],
        [
          "No possible change to valve function",
          "Leaflet integrity is relevant to closing function.",
        ],
      ),
      q(
        "Two valve specimens have platelet-fibrin deposits. Microorganisms are demonstrated within only one deposit. What distinction is justified from the evidence given?",
        [
          "Microbial involvement is demonstrated in one but not established in the other",
          "A shared matrix alone does not demonstrate organisms in both samples.",
        ],
        [
          "Both are shown infectious solely by the shared matrix",
          "The matrix is not specific for microbial infection.",
        ],
        [
          "Neither can be infectious because fibrin is present",
          "Fibrin commonly occurs in infected vegetations.",
        ],
        [
          "The specimen without demonstrated organisms must be proved sterile",
          "Absence of demonstration in this comparison is not proof of sterility.",
        ],
      ),
    ],
  ],
  [
    "CV28",
    "Cardiomyopathy morphology and function",
    ["cm", "cm2"],
    `One way to organise cardiomyopathies is to describe the observed phenotype before trying to name the cause. In a simplified comparison, a hypertrophic phenotype centres on increased ventricular wall thickness not fully explained by the expected loading conditions. A dilated phenotype combines ventricular enlargement and impaired systolic function not sufficiently explained by abnormal load or coronary disease. A restrictive phenotype centres on limited filling with restrictive physiology; a large ventricular cavity is not required. Other phenotypes exist, and the same person can show overlapping traits. The label is not a shortcut to a gene or exposure. Loading conditions, coronary disease, valves and congenital anatomy all matter when deciding what explains a structural change. For a teaching comparison, write separate observations about cavity size, wall shape, filling and ejection. If a finding is unknown, leave it unknown rather than forcing the case into one category. These examples teach how phenotypes differ, not how to diagnose an individual from one measurement.`,
    "Trap: Phenotype describes morphology and function; it does not by itself identify a cause.",
    [
      q(
        "In a phenotype-first comparison, which observation is central to a hypertrophic pattern?",
        [
          "Increased ventricular wall thickness not explained by loading alone",
          "The finding is a wall trait considered with potential explanations.",
        ],
        [
          "A dilated, weakly contracting ventricle without abnormal thickness",
          "That description is closer to the stated dilated model.",
        ],
        [
          "Isolated pericardial constraint with normal myocardial structure",
          "This is an external constraint rather than the stated muscle phenotype.",
        ],
        [
          "An atrial shunt with no myocardial findings",
          "This does not describe ventricular morphology.",
        ],
      ),
      q(
        "Which pair best fits the dilated phenotype in the provided simplified framework?",
        [
          "Enlarged ventricular cavity and impaired systolic contraction",
          "Both are part of the phenotype being compared.",
        ],
        [
          "Increased wall thickness with no enlargement and no reported systolic impairment",
          "This does not provide the dilated phenotype pair.",
        ],
        [
          "Restrictive filling with no evidence of dilation or impaired systolic contraction",
          "Filling alone does not establish this pattern.",
        ],
        [
          "Isolated backward flow through an anatomically absent leaflet",
          "A primary valve lesion is not the stated myocardial pattern.",
        ],
      ),
      q(
        "Which functional observation is central to the restrictive phenotype comparison?",
        [
          "Limited diastolic filling",
          "Restricted filling is the dominant mechanical feature in the comparison.",
        ],
        ["Mandatory ventricular dilation", "A large cavity is not required."],
        [
          "An obligatory hole in the ventricular septum",
          "That is a separate congenital structure.",
        ],
        [
          "Mandatory failure of myocardial systole before filling changes",
          "The key trait is diastolic, not a required sequence of systolic failure.",
        ],
      ),
      q(
        "A ventricle has thick walls and is exposed to long-standing abnormal pressure load. Which statement is justified by wall thickness alone?",
        [
          "It describes a trait, but does not resolve what caused it",
          "Loading must be considered as an alternative or accompanying explanation.",
        ],
        [
          "It proves one inherited cause",
          "Thickness alone cannot identify genetic aetiology.",
        ],
        [
          "It excludes an effect of loading",
          "The stated loading may contribute.",
        ],
        [
          "It defines the restrictive phenotype independently of filling",
          "Restriction is functional and needs separate evidence.",
        ],
      ),
      q(
        "A comparison gives cavity enlargement and poor contraction in model A, and impaired filling without marked enlargement in model B. Which mapping best preserves the observations?",
        [
          "A is dilated-like; B has restrictive physiology",
          "This names the observed pattern without assigning an aetiology.",
        ],
        [
          "A is restrictive solely due to enlargement; B is dilated despite no major enlargement",
          "This swaps the distinguishing observations.",
        ],
        [
          "Both have one proven genotype",
          "Neither description establishes genotype.",
        ],
        [
          "Both must have primary valve disease",
          "No causal valve finding is provided.",
        ],
      ),
    ],
  ],
  [
    "CV29",
    "Pericardial inflammation, effusion and constraint",
    ["peri", "anatomy"],
    `The pericardium surrounds the heart, so a lesion there can affect filling even when the muscle itself is not the primary site of the problem. Pericarditis describes inflammation. Pericardial effusion describes excess fluid in the space around the heart. These can occur together, but neither term automatically implies the other. Tamponade is a haemodynamic consequence: surrounding fluid under enough pressure interferes with filling and can reduce output. The rate of accumulation and the capacity of the surrounding envelope influence whether a given volume becomes mechanically important. Constriction describes another mechanism in which a stiff pericardium limits diastolic expansion. Imaging that simply shows fluid cannot, by itself, establish how much filling was impaired. Likewise, impaired filling could arise from myocardial stiffness rather than the external envelope. In a diagram, locate the altered structure, then ask whether the finding is inflammation, fluid, or a functional limitation on filling. Clinical diagnosis and procedural decisions are outside this exercise.`,
    "Trap: Effusion is the presence of fluid, not a synonym for haemodynamic tamponade.",
    [
      q(
        "Which term simply records excess fluid in the pericardial space?",
        [
          "Pericardial effusion",
          "The term describes an anatomic fluid finding.",
        ],
        [
          "Tamponade regardless of filling",
          "This requires a haemodynamic effect, not just fluid.",
        ],
        [
          "Constrictive physiology by definition",
          "That is a limitation of filling from restricted expansion.",
        ],
        [
          "Myocardial inflammation by definition",
          "The fluid is located outside the myocardium.",
        ],
      ),
      q(
        "Which functional result best captures tamponade in a fluid-filled model?",
        [
          "Extrinsic pressure impairs diastolic filling",
          "External compression makes expansion and filling more difficult.",
        ],
        [
          "Ventricular contraction forces the fluid into a coronary artery",
          "That is not how the surrounding fluid compromises pumping.",
        ],
        [
          "Filling improves as pressure around the heart rises",
          "This is the opposite direction in the stated model.",
        ],
        [
          "The amount of fluid never changes filling under any circumstances",
          "The syndrome specifically includes a filling effect.",
        ],
      ),
      q(
        "What distinguishes pericardial constriction from simple fluid accumulation in a simplified model?",
        [
          "A stiff envelope limits expansion during filling",
          "The constraint arises from reduced expansion of the enclosing tissue.",
        ],
        [
          "The presence of every trace of pericardial fluid",
          "The normal space may have a little lubricating fluid.",
        ],
        [
          "A primary intraventricular septal hole",
          "That shunt is unrelated to external encasement.",
        ],
        [
          "A large ventricular cavity is required",
          "The mechanism is restriction of filling, not mandatory cavity enlargement.",
        ],
      ),
      q(
        "Two lab models contain the same added pericardial fluid volume but differ in how quickly it accumulated. Why might their filling responses differ?",
        [
          "A faster increase can exceed the envelope’s capacity to accommodate it",
          "Time to accommodate the volume influences surrounding pressure.",
        ],
        [
          "Equal volume forces the same pericardial pressure in all settings",
          "Pressure can vary with the properties and adaptation of the envelope.",
        ],
        [
          "Slow accumulation imposes greater pressure simply because the fluid is present longer",
          "The envelope can accommodate gradual change, so longer exposure alone does not fix the pressure.",
        ],
        [
          "Only the muscle’s contractility can explain the difference",
          "The external pressure surrounding the ventricle can change independently of contractility.",
        ],
      ),
      q(
        "An intact artificial ventricle fills poorly inside a rigid surrounding sleeve; filling improves when the sleeve’s stiffness is removed. What mechanism is demonstrated?",
        [
          "External constraint of diastolic expansion",
          "Changing the envelope changed filling without changing the intrinsic pump.",
        ],
        [
          "Isolated intrinsic myocardial restriction is proved",
          "The change was in the surrounding sleeve rather than myocardial stiffness.",
        ],
        [
          "Valve regurgitation is established",
          "The experiment does not test valve closure.",
        ],
        [
          "A changing coronary plaque caused the difference",
          "Coronary anatomy was not varied.",
        ],
      ),
    ],
  ],
  [
    "CV30",
    "Left-to-right and right-to-left shunts",
    ["achd", "congenital"],
    `A shunt is a route carrying blood between pathways that would otherwise be more separate. Direction depends on the prevailing pressure and resistance relationships and on the location of the connection. In a simple postnatal left-to-right ventricular example, some blood sent from the left side joins the pulmonary pathway again. This increases pulmonary flow relative to systemic flow in an isolated steady-state model. It need not directly lower systemic arterial oxygenation by adding systemic venous blood to the aorta. In a right-to-left example, some relatively deoxygenated blood instead reaches systemic output without first completing the pulmonary circuit, which can reduce systemic saturation. A long-standing large left-to-right shunt may contribute to pulmonary vascular disease; in some cases the direction can become bidirectional or reverse. The hole does not need to move for that to happen. Work from the measured or stated direction rather than a lesion name alone, and keep this toy circuit separate from complex mixing or simultaneous shunts.`,
    "Trap: The existence and location of a communication do not guarantee the same flow direction indefinitely.",
    [
      q(
        "In a simplified isolated left-to-right shunt, what happens to some blood leaving the left-sided pathway?",
        [
          "It recirculates through the pulmonary pathway",
          "The diverted flow joins the right side and can be sent to the lungs again.",
        ],
        [
          "It bypasses the lungs on its way from right to left",
          "That describes the opposite direction.",
        ],
        [
          "It returns to the placenta in a normal postnatal model",
          "The placenta is not in the stated circuit.",
        ],
        [
          "It is removed from both circulations",
          "The shunt reroutes blood rather than removing it.",
        ],
      ),
      q(
        "Why can an isolated right-to-left shunt lower systemic arterial oxygen saturation?",
        [
          "Relatively deoxygenated blood reaches systemic outflow without first traversing the lungs",
          "Venous blood can mix into the arterial output.",
        ],
        [
          "Oxygenated blood is simply redirected back to the lungs",
          "That describes a left-to-right recirculation mechanism.",
        ],
        [
          "The lung tissue is necessarily the primary abnormality",
          "An intracardiac route can bypass otherwise functioning lungs.",
        ],
        [
          "The systemic output cannot contain any mixed blood",
          "The altered path allows mixing.",
        ],
      ),
      q(
        "In a toy steady-state model pulmonary flow is 8 L/min and systemic flow is 5 L/min with one net shunt. Which direction does the extra pulmonary flow support?",
        [
          "Net left-to-right",
          "The extra pulmonary flow represents recirculation through the lung pathway.",
        ],
        [
          "Net right-to-left",
          "This would tend to reduce pulmonary flow relative to systemic flow in the simple model.",
        ],
        [
          "No shunt under the stated assumptions",
          "Flow through the two circuits would be equal without a net shunt in this model.",
        ],
        [
          "The flows suffice to locate a specific chamber-level hole",
          "The flows can suggest net direction, not the precise site.",
        ],
      ),
      q(
        "A fixed connection first carries left-to-right flow. What can eventually favour reversal without a new opening forming?",
        [
          "A large increase in pulmonary vascular resistance affecting the pressure balance",
          "Altered resistance can change the relative pressures driving flow across the communication.",
        ],
        [
          "The names of the two chambers changing",
          "Anatomical names do not determine flow.",
        ],
        [
          "Unchanged pressures, resistances and flow patterns by stipulation",
          "This leaves the driving conditions unchanged.",
        ],
        [
          "The mere presence of the same opening with no haemodynamic change",
          "An unchanged opening does not alone explain a reversal.",
        ],
      ),
      q(
        "A schematic previously showed more flow to the lungs than to the body, but now shows a fixed communication with net flow entering the systemic side from the venous side. What has changed most directly?",
        [
          "Net direction has reversed, allowing venous admixture to systemic output",
          "The new arrow describes right-to-left passage despite the same site.",
        ],
        [
          "The original communication is proved to have disappeared",
          "The communication remains in the schematic.",
        ],
        [
          "More blood is necessarily recirculating through the pulmonary bed",
          "The new direction instead bypasses that bed for the diverted portion.",
        ],
        [
          "The exact pulmonary vascular resistance is known from the arrow",
          "Direction alone does not give the magnitude of resistance.",
        ],
      ),
    ],
  ],
];
const slots = [
  "diagnostic-proposal",
  "practice-proposal",
  "practice-proposal",
  "practice-proposal",
  "transfer-proposal",
];
export const records = concepts.flatMap(
  ([id, title, refs, note, reviewTrap, questions], n) => {
    const anchors = refs.map((k) => ({ ...evidence[k], checkedOn }));
    const meta = {
      unitId: id,
      status: "web_checked_draft",
      scope: "cardiovascular pathology concepts; not clinical guidance",
      anchors,
    };
    // Clinical-definition items remain Tier A even though there are no patient instructions.
    const tier = ["CV23", "CV26", "CV27", "CV28", "CV29", "CV30"].includes(id)
      ? "A"
      : "B";
    return [
      {
        kind: "note",
        tier,
        body: { ...meta, itemId: id + "-N", title, note, reviewTrap },
      },
      ...questions.map(({ stem, choices }, i) => {
        const answerIndex = (n * 3 + i + 2) % 4;
        const options = choices
          .slice(1)
          .map(([text, rationale]) => ({ text, rationale }));
        options.splice(answerIndex, 0, {
          text: choices[0][0],
          rationale: choices[0][1],
        });
        return {
          kind: "question",
          tier,
          body: {
            ...meta,
            itemId: id + "-Q" + (i + 1),
            slot: slots[i],
            title: title + " · question " + (i + 1),
            stem,
            options,
            answer: "ABCD"[answerIndex],
            answerIndex,
          },
        };
      }),
    ];
  },
);
