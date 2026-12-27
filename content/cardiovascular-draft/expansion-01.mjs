const open = "https://openstax.org/books/anatomy-and-physiology-2e/pages/";
const pmc = "https://pmc.ncbi.nlm.nih.gov/articles/";
export const checkedOn = "2026-12-06";
export const evidence = {
  surfaces: {
    label:
      "Severn Postgraduate Medical Education · Core clinical anatomy and physiology",
    url: "https://surgery.severndeanery.nhs.uk/assets/Surgery/Events/thorax-spine-objectives3.pdf#page=11",
    locator: "Page 11, external surface orientation; not management guidance",
  },
  dominance: {
    label: "European Heart Journal – Cardiovascular Imaging · CONFIRM registry",
    url: "https://academic.oup.com/ehjcimaging/article/16/8/853/2397414",
    locator:
      "Introduction, PDA origin as the dominance label; no use of prevalence or clinical outcome results",
  },
  surfaceAnatomy: {
    label: "Society of Thoracic Surgeons · Cardiac anatomy",
    url: "https://consult.sts.org/sts/view/Cardiac-and-Congenital/1864009/5/Cardiac_Anatomy",
    locator: "Cardiac surfaces and pericardial reflections",
  },
  arteries: {
    label: "OpenStax A&P 2e · §19.1 Heart anatomy",
    url: open + "19-1-heart-anatomy",
    locator:
      "Coronary Arteries and Fig. 19.15; typical courses only, not dominance prevalence or treatment",
  },
  veins: {
    label: "OpenStax A&P 2e · §19.1 Heart anatomy",
    url: open + "19-1-heart-anatomy",
    locator:
      "Coronary Veins and Fig. 19.15; outflow of coronary sinus and anterior cardiac veins",
  },
  fetal: {
    label: "OpenStax A&P 2e · §20.6 Fetal circulation",
    url: open + "20-6-development-of-blood-vessels-and-fetal-circulation",
    locator:
      "Fetal Circulation; Fig. 20.44 (three shunts and postnatal remnants)",
  },
  fetus: {
    label: "StatPearls · Embryology, Fetal Circulation",
    url: "https://www.ncbi.nlm.nih.gov/books/NBK537149/",
    locator:
      "Embryology and Developmental Process; shunt connections and transition at birth, without timing claims",
  },
  partitions: {
    label: "Development · Partitioning the heart",
    url: pmc + "PMC3424040/",
    locator:
      "Atrioventricular septation and outflow tract septation; contributions, not sole-cell-lineage claims",
  },
  development: {
    label: "OpenStax A&P 2e · §19.5 Development of the heart",
    url: open + "19-5-development-of-the-heart",
    locator:
      "Structure of the Primitive Heart and Partitioning; exclude milestone dates",
  },
  venous: {
    label: "Critical Care · Venous return and mean systemic filling pressure",
    url: pmc + "PMC9128096/",
    locator: "Simplified venous return model; stressed and unstressed volume",
  },
  pump: {
    label: "OpenStax A&P 2e · §20.2 Blood flow and pressure",
    url: open + "20-2-blood-flow-blood-pressure-and-resistance",
    locator: "Venous System and Fig. 20.15 skeletal-muscle pump",
  },
  starling: {
    label: "Levick & Michel · Revised Starling principle",
    url: "https://pubmed.ncbi.nlm.nih.gov/20200043/",
    locator:
      "Abstract: glycocalyx, steady-state filtration, transient absorption, tissue-specific exceptions",
  },
  capillary: {
    label: "OpenStax A&P 2e · §20.3 Capillary exchange",
    url: open + "20-3-capillary-exchange",
    locator:
      "Diffusion, filtration and lymphatic return only; supersede its arterial-to-venous reabsorption cartoon and volume estimates",
  },
  pv: {
    label: "CV Physiology · Ventricular pressure-volume relationship",
    url: "https://cvphysiology.com/cardiac-function/cf024",
    locator:
      "Four phases; Fig. LV pressure-volume loop; width and enclosed area",
  },
  cycle: {
    label: "OpenStax A&P 2e · §19.3 Cardiac cycle",
    url: open + "19-3-cardiac-cycle",
    locator:
      "Ventricular systole, ventricular diastole, and open/closed valves",
  },
  coronary: {
    label: "Comprehensive Physiology · Regulation of Coronary Blood Flow",
    url: pmc + "PMC5966026/",
    locator:
      "Phasic coronary blood flow and ventricular compression; contrast LV and RV",
  },
  coronaryDepth: {
    label:
      "Cardiovascular Research · The coronary circulation in healthy and diseased states",
    url: pmc + "PMC11096616/",
    locator:
      "Perfusion pressure and myocardial extravascular compression; dependence of deep LV layers on diastole",
  },
  posture: {
    label:
      "Physiological Reports · Circulatory adjustment after active standing",
    url: pmc + "PMC8103784/",
    locator:
      "First-minute response, central volume shifts, and active standing vs passive tilt",
  },
  dynamic: {
    label: "OpenStax A&P 2e · §20.4 Vascular regulation",
    url: open + "20-4-homeostatic-regulation-of-the-vascular-system",
    locator:
      "Exercise and blood flow; cardiac output and perfusion direction only",
  },
};
const q = (stem, correct, ...distractors) => ({
  stem,
  choices: [correct, ...distractors],
});
export const concepts = [
  [
    "CV11",
    "Cardiac surfaces and relations",
    ["surfaces", "surfaceAnatomy"],
    `When orienting a heart specimen, use the body around it rather than the shape of a diagram. The sternocostal surface faces anteriorly and is made mainly by the right ventricle. The inferior surface rests on the diaphragm and includes both ventricles, with the left ventricle forming the greater part. In the gross-anatomy convention used here, the base is the posterior aspect, formed chiefly by the left atrium; the pulmonary venous openings help identify this surface. The apex is the pointed part of the left ventricle. It points down and to the left, rather than straight toward the feet. A frontal picture can make the chambers look like pairs arranged side by side, but this hides their front-to-back relationships. Rotate an imaginary heart from its front to its back: the most prominent right ventricular surface moves away while the broad atrial region comes into view. Mark the apex separately before attempting to name the borders.`,
    "Trap: In this convention, the anatomical base is the posterior surface, not the diaphragmatic surface.",
    [
      q(
        "A model is oriented to show the heart surface nearest the back of the sternum. Which chamber forms most of that surface?",
        [
          "Right ventricle",
          "The right ventricle forms most of the sternocostal surface.",
        ],
        [
          "Left ventricle",
          "It contributes, but it does not dominate this surface.",
        ],
        ["Left atrium", "It contributes mainly to the posterior base."],
        [
          "Right atrium",
          "It contributes to the anterior surface but does not form most of it.",
        ],
      ),
      q(
        "Two ventricles are visible on the surface resting against the diaphragm. Which usually contributes the greater area?",
        [
          "Left ventricle",
          "It contributes the larger part of the inferior surface.",
        ],
        [
          "Right ventricle",
          "It contributes a smaller portion of the inferior surface.",
        ],
        [
          "Left atrium",
          "It mainly contributes to the posterior atrial surface.",
        ],
        [
          "Right atrium",
          "It is not one of the two main contributors to the inferior surface.",
        ],
      ),
      q(
        "A removable marker is placed on the pointed muscular apex. Which chamber wall carries the marker?",
        ["Left ventricle", "The left ventricle forms the tip of the heart."],
        [
          "Right ventricle",
          "It lies prominently anteriorly but does not form the apex.",
        ],
        [
          "Left atrium",
          "The left atrium is associated with the opposite, posterior region.",
        ],
        [
          "Right atrium",
          "The right atrium is associated with systemic venous openings, not the tip.",
        ],
      ),
      q(
        "Which landmark favours identifying a broad cardiac surface as the posterior base rather than the inferior ventricular surface?",
        [
          "Pulmonary veins entering the left atrium",
          "The venous openings mark the atrial region of the base.",
        ],
        [
          "The pointed left ventricular apex",
          "The apex is opposite the broad atrial base.",
        ],
        [
          "Right ventricular free wall facing the sternum",
          "This relation locates the sternocostal surface.",
        ],
        [
          "Both ventricles resting on the diaphragm",
          "This describes the diaphragmatic rather than posterior atrial surface.",
        ],
      ),
      q(
        "An unlabeled scan shows an atrial chamber behind the ventricle immediately deep to the sternum. The atrial chamber receives vessels from both lungs. Which pair fits?",
        [
          "Left atrium behind right ventricle",
          "The pulmonary veins locate the left atrium; the most anterior chamber is the right ventricle.",
        ],
        [
          "Left atrium behind left ventricle",
          "The receiving chamber fits, but the stated anterior surface is predominantly right ventricular.",
        ],
        [
          "Right atrium behind right ventricle",
          "The ventricular position fits but lung veins drain to the left atrium.",
        ],
        [
          "Right atrium behind left ventricle",
          "Neither the venous entry nor the predominant anterior ventricle fits.",
        ],
      ),
    ],
  ],
  [
    "CV12",
    "Coronary artery course and territory",
    ["arteries", "dominance"],
    `Start with two openings in the aortic root, then trace the surface grooves rather than assigning every bit of muscle to a rigid map. The left anterior descending artery follows the anterior interventricular groove and sends branches into the anterior part of the interventricular septum and adjoining ventricular myocardium. The circumflex travels in the left part of the atrioventricular groove. The right coronary artery follows the right part of that groove. On the opposite side of the heart, the posterior descending artery runs in the posterior interventricular groove. The term coronary dominance is commonly taught by asking which arterial system gives rise to the posterior descending artery. In the specified right-dominant pattern that branch comes from the right coronary artery; in a left-dominant pattern it arises from the circumflex. Vessel distributions vary and may overlap. This map is for identifying named branches on an anatomical picture; it cannot determine the exact extent of injury in an individual.`,
    "Trap: The artery supplying the posterior descending branch defines the simplified dominance label, not heart size or arterial calibre.",
    [
      q(
        "An artery runs toward the apex in the anterior interventricular groove. Which name belongs on its label?",
        [
          "Left anterior descending artery",
          "It is also called the anterior interventricular artery.",
        ],
        [
          "Circumflex artery",
          "It travels in the left atrioventricular groove.",
        ],
        [
          "Posterior descending artery",
          "It follows the interventricular groove on the posterior side.",
        ],
        [
          "Right coronary artery",
          "It initially runs in the right atrioventricular groove.",
        ],
      ),
      q(
        "Which major left coronary branch curves around the left atrioventricular groove?",
        [
          "Circumflex artery",
          "It follows the groove between left atrium and left ventricle.",
        ],
        [
          "Posterior descending artery",
          "Its named track is in the posterior interventricular groove.",
        ],
        [
          "Left anterior descending artery",
          "It follows the anterior interventricular groove.",
        ],
        [
          "Acute marginal artery",
          "This usually leaves the right coronary system toward the right ventricular margin.",
        ],
      ),
      q(
        "Which myocardial structure receives perforating branches from the anterior interventricular artery in the usual map?",
        [
          "Anterior portion of the interventricular septum",
          "Septal branches leave the LAD and enter the septum.",
        ],
        [
          "Posterior left atrial wall",
          "The standard LAD perforator territory is in the ventricular septum rather than the left atrium.",
        ],
        [
          "Right atrial appendage",
          "The LAD perforators enter the ventricular septum rather than atrial myocardium.",
        ],
        [
          "Posterior septum near the cardiac crux",
          "In the standard map this lies nearer the posterior descending arterial supply.",
        ],
      ),
      q(
        "In a model explicitly labelled right dominant, the posterior descending artery has had its origin erased. Which parent restores the intended anatomy?",
        [
          "Right coronary artery",
          "In a right-dominant pattern this branch arises from the RCA.",
        ],
        [
          "Left anterior descending artery",
          "The LAD is the distinct anterior branch.",
        ],
        [
          "Left circumflex artery",
          "That origin would describe the simplified left-dominant pattern.",
        ],
        [
          "Pulmonary trunk",
          "It is not the parent of the branch in normal coronary anatomy.",
        ],
      ),
      q(
        "A schematic shows a branch from the left atrioventricular groove turning into the posterior interventricular groove. Which annotation best fits this simplified dominance scheme?",
        [
          "Circumflex origin of the posterior descending artery; left dominance",
          "Left-sided dominance is assigned by this posterior branch origin.",
        ],
        [
          "Circumflex origin of the posterior descending artery; right dominance",
          "The recorded left arterial origin would not be called right dominance.",
        ],
        [
          "Right coronary origin of the LAD; left dominance",
          "The branch course is posterior, not anterior, and the parent runs on the left.",
        ],
        [
          "LAD origin from the pulmonary trunk; right dominance",
          "Neither the track nor the stated parent supports this annotation.",
        ],
      ),
    ],
  ],
  [
    "CV13",
    "Venous drainage of the heart",
    ["veins", "surfaceAnatomy", "surfaces"],
    `The veins that drain the myocardium are a separate network from the veins that deliver systemic or pulmonary blood to the chambers. A large share of myocardial venous outflow collects in the coronary sinus, a channel in the posterior atrioventricular groove with an opening into the right atrium. The great cardiac vein follows the anterior interventricular groove for part of its course; its proximity to the LAD is a useful landmark, but the vein carries blood away from the tissue that the artery supplies. On the other side, the middle cardiac vein follows the posterior interventricular groove and joins the coronary sinus. Not every named cardiac vein uses the same collector. Anterior cardiac veins on the right ventricle may empty directly into the right atrium. If a diagram emphasizes all the major tributaries of the sinus, add a separate arrow for that direct route so the exception does not disappear in the simplified drawing.`,
    "Trap: Both routes can end in the right atrium; only one necessarily passes through the coronary sinus.",
    [
      q(
        "Where does the coronary sinus empty in normal anatomy?",
        ["Right atrium", "Its ostium opens into the right atrium."],
        [
          "Left atrium",
          "The left atrium receives pulmonary rather than coronary sinus return.",
        ],
        [
          "Right ventricle",
          "The atrium is entered before passing the tricuspid valve.",
        ],
        [
          "Inferior vena cava",
          "The two structures have distinct entries to the atrium.",
        ],
      ),
      q(
        "Which vein is the anatomical companion of the LAD in the anterior interventricular groove?",
        ["Great cardiac vein", "It shares this groove for part of its course."],
        [
          "Middle cardiac vein",
          "It tracks the posterior interventricular groove.",
        ],
        ["Pulmonary vein", "It returns blood from a lung to the left atrium."],
        [
          "Superior vena cava",
          "It enters the atrium but does not run in this groove.",
        ],
      ),
      q(
        "Which named veins on the front of the right ventricle are a standard exception to drainage via the coronary sinus?",
        [
          "Anterior cardiac veins",
          "They may pass directly into the right atrium.",
        ],
        ["Great cardiac vein", "It is part of the sinus drainage network."],
        ["Middle cardiac vein", "It typically joins the sinus."],
        [
          "Pulmonary veins",
          "They are not myocardial drainage from this ventricular surface.",
        ],
      ),
      q(
        "A posterior dissection shows a vein next to the posterior descending artery. Which name fits their shared groove?",
        [
          "Middle cardiac vein",
          "The middle cardiac vein follows the posterior interventricular groove.",
        ],
        [
          "Great cardiac vein",
          "It initially tracks the anterior rather than posterior interventricular groove.",
        ],
        [
          "Anterior cardiac vein",
          "Those drain the anterior right ventricular surface.",
        ],
        [
          "Left inferior pulmonary vein",
          "It approaches the left atrium from the lung, not the interventricular groove.",
        ],
      ),
      q(
        "Two teaching circuits deliver coloured liquid to the right atrium. One comes from an anterior interventricular vein, the other from anterior right ventricular cardiac veins. Which intermediate collector distinguishes the first route?",
        [
          "Coronary sinus",
          "The great cardiac vein feeds the sinus; anterior cardiac veins can avoid it.",
        ],
        [
          "Inferior vena cava",
          "Neither is defined by emptying into the inferior vena cava.",
        ],
        [
          "Pulmonary trunk",
          "The pulmonary trunk is arterial outflow from the right ventricle.",
        ],
        [
          "Left atrium",
          "Both routes are specified as right atrial outflow from myocardium.",
        ],
      ),
    ],
  ],
  [
    "CV14",
    "Fetal circulation connections",
    ["fetal", "fetus"],
    `The fetal circulation uses the placenta for gas exchange, so trace each vessel relative to the fetus, not by assuming that every vein carries less oxygenated blood than every artery. The umbilical vein brings relatively oxygenated blood from the placenta; the umbilical arteries carry blood back toward it. Three short circuits solve different routing problems. The ductus venosus diverts some incoming umbilical venous blood toward the inferior vena cava, bypassing much of the hepatic microcirculation for that stream. The foramen ovale permits a right-to-left route between the atria. The ductus arteriosus provides another path that bypasses the pulmonary vascular bed, from the pulmonary arterial side to the descending aorta. They are not interchangeable pathways. At birth, lung expansion and the change in circulatory pressures remove the need for these fetal patterns. The opened pulmonary circuit and increased left atrial pressure relative to the right help appose the foramen ovale flap; functional closure is not an immediate guarantee of permanent fusion.`,
    "Trap: Get the endpoints before naming the shunt; two different shunts bypass the lungs.",
    [
      q(
        "Which vessel brings relatively oxygenated blood from placenta toward fetus?",
        [
          "Umbilical vein",
          "It is the return path from placental exchange toward the fetus.",
        ],
        ["Umbilical artery", "It conveys blood in the other direction."],
        [
          "Pulmonary artery",
          "It is downstream of the right ventricle, not the placental inflow.",
        ],
        [
          "Ductus arteriosus",
          "It connects two parts of the fetal arterial circulation.",
        ],
      ),
      q(
        "Which shortcut connects umbilical venous inflow toward the inferior vena cava without traversing much of the hepatic circulation?",
        [
          "Ductus venosus",
          "It offers a venous route around much of the fetal liver.",
        ],
        [
          "Ductus arteriosus",
          "It connects pulmonary arterial blood to the descending aorta.",
        ],
        ["Foramen ovale", "It is between the atria."],
        ["Umbilical artery", "It is a route from fetus to placenta."],
      ),
      q(
        "A fetal flow segment goes directly from right atrium to left atrium. Which label is correct?",
        ["Foramen ovale", "This shunt directly crosses the atrial partition."],
        ["Ductus venosus", "It acts before blood reaches the atrium."],
        [
          "Ductus arteriosus",
          "It joins arterial streams beyond the heart chambers.",
        ],
        ["Tricuspid orifice", "It leads from right atrium to right ventricle."],
      ),
      q(
        "In a fetal diagram, what is the connection from pulmonary arterial side into descending aorta?",
        [
          "Ductus arteriosus",
          "It permits blood to bypass much of the pulmonary arterial bed.",
        ],
        ["Ductus venosus", "It is a venous route near the liver."],
        ["Foramen ovale", "It is a communication between atria."],
        ["Umbilical vein", "It is fetal inflow from the placenta."],
      ),
      q(
        "In a birth-transition model, the left atrial pressure rises above the right without structural fusion occurring yet. Which immediate effect best fits the changed gradient?",
        [
          "Functional apposition of the foramen ovale flap",
          "The reversed interatrial gradient pushes the flap toward closure even before fusion.",
        ],
        [
          "Greater fetal right-to-left flow through the foramen ovale",
          "This would require the gradient to favour right-to-left flow.",
        ],
        [
          "Immediate anatomical fusion of the atrial septa",
          "Pressure changes can appose tissues without instantly fusing them.",
        ],
        [
          "Functional closure of the ductus venosus by this same atrial flap",
          "The ductus venosus is a distinct connection near the liver.",
        ],
      ),
    ],
  ],
  [
    "CV15",
    "Cardiac septation and outflow development",
    ["partitions", "development"],
    `A useful way to organise cardiac development is by location. The looping primitive tube begins as a path with one direction of flow; later partitions separate the atria, ventricles, atrioventricular junction and arterial outlets. At the atrioventricular junction, the endocardial cushions participate in dividing a common canal into right and left channels. They also contribute to neighbouring valve and septal structures. The outflow tract has its own cushions and contributors. Those tissues participate in separating the common outward passage into the pathways leading to the aorta and pulmonary trunk. Cardiac neural crest cells contribute to this outflow process but are not the only participating lineage. The muscular ventricular septum and the tissue completing its upper boundary have different developmental contributions. Do not force all four kinds of partitioning under one event or one cell type. For this foundational map, identify where a developmental step acts before predicting which adjacent structures could be involved.`,
    "Trap: The atrioventricular cushions and the outflow cushions act in different places even though both are described as cushions.",
    [
      q(
        "Which structures participate in dividing the common atrioventricular canal into right and left channels?",
        [
          "Atrioventricular endocardial cushions",
          "Their growth and joining help partition the junction.",
        ],
        [
          "Umbilical arteries",
          "They connect fetal and placental circulations.",
        ],
        [
          "Coronary sinus tributaries",
          "These transport venous blood rather than partitioning the common canal.",
        ],
        [
          "Aortic arch arteries alone",
          "They are arterial developmental structures, not the AV canal partition.",
        ],
      ),
      q(
        "What does septation of the common cardiac arterial outflow help establish?",
        [
          "Separate aortic and pulmonary outflow pathways",
          "The two great arterial routes are separated during outflow development.",
        ],
        [
          "Separate systemic and pulmonary venous entry sites only",
          "Those are inflow structures, not the common arterial outlet.",
        ],
        [
          "Separate layers of the pericardium",
          "The pericardial membranes are not formed by outflow septation.",
        ],
        [
          "A communication through the interatrial wall",
          "An atrial connection is not the result of separating the arterial outlet.",
        ],
      ),
      q(
        "Which group contributes to cardiac outflow tract septation alongside other lineages?",
        [
          "Cardiac neural crest cells",
          "They participate in development of the outflow cushions.",
        ],
        [
          "Mature alveolar epithelial cells",
          "Alveolar cells are not the stated outflow lineage.",
        ],
        [
          "Circulating red cells",
          "Carriers of oxygen do not provide this structural lineage.",
        ],
        [
          "Mature skeletal myofibres",
          "These are not the developing cardiac outflow cushion lineage.",
        ],
      ),
      q(
        "Which statement best distinguishes the two cushion systems in a simplified developing-heart model?",
        [
          "AV cushions act at the inlet junction; outflow cushions act at the arterial outlet",
          "The locations determine which common pathway is being partitioned.",
        ],
        [
          "Both divide the atria at the pulmonary venous entrance",
          "Neither cushion system is defined by dividing a pulmonary venous entrance.",
        ],
        [
          "Both act specifically to divide the common atrioventricular canal",
          "The outflow cushions act downstream of that canal.",
        ],
        [
          "AV cushions act at arterial outlets; outflow cushions divide the atrioventricular inlet",
          "The locations have been swapped.",
        ],
      ),
      q(
        "A fictional embryo model forms distinct right and left atrioventricular channels but retains one common arterial exit. Which developmental process should be checked first in the model?",
        [
          "Partitioning of the cardiac outflow tract",
          "The separate AV channels indicate inlet partitioning occurred; the defect is outlet separation.",
        ],
        [
          "Joining of atrioventricular cushions alone",
          "It would mainly explain a shared inlet, which this model lacks.",
        ],
        [
          "Drainage of anterior cardiac veins",
          "Venous drainage cannot explain the shared arterial lumen.",
        ],
        [
          "Closure of the fetal atrial flap",
          "It changes atrial flow, not the formation of separate arterial outlets.",
        ],
      ),
    ],
  ],
  [
    "CV16",
    "Venous return and capacitance",
    ["venous", "pump"],
    `The systemic veins do more than pass blood back to the heart. They can contain a substantial volume at relatively low pressure. A simple reservoir model divides this volume into an unstressed component that fills the vessel without distending it and a stressed component that stretches the wall and creates recoil pressure. With total volume fixed, changing venous tone can redistribute blood between these components. In the standard simplified venous return equation, mean systemic filling pressure is the upstream term and right atrial pressure is the downstream term. Divide their difference by resistance to venous return. Changing one term in this model does not imply that the others will stay fixed in a person; questions must explicitly hold them constant. In the legs, contractions of surrounding muscles compress deep veins, and competent valves favour movement toward the heart. This works by moving venous blood already present, not by producing blood or replacing cardiac pumping.`,
    "Trap: Do not equate higher right atrial pressure with a larger forward gradient at fixed upstream pressure.",
    [
      q(
        "In the teaching equation, which pressure is subtracted from mean systemic filling pressure?",
        [
          "Right atrial pressure",
          "It is the downstream term for systemic venous return.",
        ],
        [
          "Left atrial pressure",
          "It is not the receiving pressure for systemic venous return.",
        ],
        [
          "Peak aortic pressure",
          "It is an arterial maximum rather than the downstream atrial term.",
        ],
        [
          "Pulmonary capillary pressure",
          "It belongs to a different vascular circuit.",
        ],
      ),
      q(
        "At unchanged total blood volume, what can systemic venoconstriction do to the model’s stressed volume?",
        [
          "Increase it by recruiting part of unstressed volume",
          "Reduced capacity shifts volume into the wall-distending component.",
        ],
        [
          "Decrease it by recruiting stressed blood into the unstressed volume",
          "In the stated reservoir model, the shift is toward the wall-distending volume.",
        ],
        [
          "Keep it unchanged because total volume is unchanged",
          "The stressed fraction can change while the total is fixed.",
        ],
        [
          "Increase it by increasing vascular capacity at a given pressure",
          "The recruitment mechanism depends on lowering, not increasing, that capacity.",
        ],
      ),
      q(
        "What makes squeezing a leg vein with surrounding skeletal muscle favour forward movement over repeated cycles?",
        [
          "One-way venous valves",
          "They limit backward flow between compressions.",
        ],
        [
          "Uniform venous pressure between contractions",
          "Uniform pressure alone does not establish a preferred direction.",
        ],
        [
          "Local compression with no check against reverse flow",
          "The compression supplies force; competent valves help rectify the resulting flow.",
        ],
        [
          "An arterial-like muscular wall in the vein",
          "The setup compresses the vein from outside; the wall is not what makes flow one-way.",
        ],
      ),
      q(
        "At fixed return resistance of 2 mmHg/(L/min), a model has mean systemic filling pressure 14 mmHg and right atrial pressure 4 mmHg. What venous return does the model predict?",
        ["5 L/min", "The driving gradient is 10 mmHg; divide by 2."],
        ["7 L/min", "This ignores the right atrial downstream pressure."],
        ["9 L/min", "The upstream and downstream pressures must not be added."],
        [
          "20 L/min",
          "Multiplying rather than dividing gives the wrong value and units.",
        ],
      ),
      q(
        "In a bench model both mean systemic filling pressure and right atrial pressure rise 3 mmHg; resistance is unchanged. What happens to predicted venous return?",
        [
          "It is unchanged",
          "The pressure difference is unchanged, so the calculated flow is unchanged.",
        ],
        [
          "It rises because upstream pressure rose",
          "That reasoning omits the equal rise in downstream pressure.",
        ],
        [
          "It falls because downstream pressure rose",
          "That reasoning omits the equal rise in upstream pressure.",
        ],
        [
          "It doubles because two pressures changed",
          "Flow depends on the difference rather than the number of changing terms.",
        ],
      ),
    ],
  ],
  [
    "CV17",
    "Microcirculation and fluid exchange",
    ["starling", "capillary"],
    `Separate two jobs at the exchange surface. Solutes can diffuse down concentration gradients, while bulk water tends to move in response to hydrostatic and oncotic gradients across the barrier. Raising capillary hydrostatic pressure while holding other terms constant tends to promote outward filtration. The endothelial glycocalyx matters because the relevant oncotic difference acts across a specialised barrier, not necessarily between plasma and a uniform sample of the entire interstitial compartment. The classic drawing in which nearly all filtrate is recovered by sustained uptake at the venous end should not be treated as a universal rule. In many tissues at steady state there is outward filtration and lymphatic return handles the excess, including fluid outside the vascular space. Transient inward movement can occur after a sudden pressure fall, and specialised beds do not all behave identically. Distinguish this use of the Starling principle for fluid exchange from Frank–Starling behaviour of the heart; the two are separate concepts despite the shared name.`,
    "Trap: A drop in hydrostatic pressure along a capillary does not by itself establish sustained net venous-end reabsorption.",
    [
      q(
        "With other filtration terms held fixed, which change favours outward water movement across a capillary?",
        [
          "Increased capillary hydrostatic pressure",
          "The outward hydraulic driving term is greater.",
        ],
        [
          "Decreased capillary hydrostatic pressure",
          "This reduces the outward pressure contribution.",
        ],
        [
          "Increased opposing interstitial hydrostatic pressure with other terms fixed",
          "Higher pressure outside the capillary reduces the outward hydraulic difference.",
        ],
        [
          "Increased opposing plasma oncotic force with other terms fixed",
          "An increase in opposing oncotic force does not favour outward movement.",
        ],
      ),
      q(
        "Which structure returns excess interstitial fluid to the circulation in the standard steady-state tissue model?",
        [
          "Lymphatic vessels",
          "They collect and help return fluid outside blood vessels.",
        ],
        [
          "Atrioventricular valves",
          "These control intracardiac flow rather than fluid collection from tissues.",
        ],
        [
          "Interventricular septum",
          "It separates ventricular chambers, not fluid compartments in tissue.",
        ],
        ["Purkinje fibres", "They conduct electrical activation."],
      ),
      q(
        "Which structure is central to the revised interpretation of the oncotic gradient across the endothelial barrier?",
        [
          "Endothelial glycocalyx",
          "Its properties are central to the relevant transbarrier protein gradient.",
        ],
        [
          "Pericardial sac",
          "This is a surrounding heart structure, not the microvascular exchange barrier.",
        ],
        [
          "Venous valve leaflet",
          "It directs bulk venous flow but does not explain the filtration barrier.",
        ],
        [
          "Bundle of His",
          "It conducts impulses without forming a vascular barrier.",
        ],
      ),
      q(
        "An illustrated lesson says every systemic capillary continuously reabsorbs most of its filtrate at the venous end. Which revision is most defensible?",
        [
          "Many steady-state tissues mainly filter; lymphatic drainage returns the excess",
          "This avoids treating sustained venous uptake as a general rule.",
        ],
        [
          "All capillaries continuously absorb along their entire length",
          "This simply replaces one universal claim with another.",
        ],
        [
          "Bulk water never crosses intact capillary walls",
          "Fluid exchange is a normal part of tissue homeostasis.",
        ],
        [
          "The direction of fluid exchange is determined by heart rate alone",
          "Hydrostatic, oncotic and barrier factors are not described by heart rate alone.",
        ],
      ),
      q(
        "A model vascular bed briefly takes up fluid right after its capillary pressure falls. What does this observation establish?",
        [
          "Transient uptake is possible without proving chronic venous-end uptake",
          "Timing matters; the transient response does not demonstrate the steady state.",
        ],
        [
          "Lymphatic vessels play no role in the steady state",
          "An immediate uptake observation does not identify removal mechanisms over time.",
        ],
        [
          "The glycocalyx must be absent",
          "A transient response does not establish loss of this layer.",
        ],
        [
          "Only the concentration gradient for solutes determines water movement",
          "The perturbation affected a hydrostatic term in bulk water exchange.",
        ],
      ),
    ],
  ],
  [
    "CV18",
    "Normal left ventricular pressure–volume loop",
    ["pv", "cycle"],
    `Read a pressure–volume loop with ventricular volume along the horizontal axis and ventricular pressure along the vertical axis. In a model with normal valves and no regurgitation, filling takes the trace from lower to greater volume. Mitral closure marks the end of filling. During the next nearly vertical segment, pressure rises at fixed volume because both valves are shut. Aortic valve opening starts ejection, which reduces chamber volume. The trace then drops nearly vertically after aortic closure while the ventricle relaxes, until the mitral valve opens again. The right and left volume extremes are the end-diastolic and end-systolic volumes. Their difference is the stroke volume. The enclosed area, in pressure multiplied by volume units, represents external stroke work. The height alone is not the work. To decode an unfamiliar diagram, identify the changing variable first; at constant volume, the direction of pressure change distinguishes the contraction segment from the relaxation segment.`,
    "Trap: The width is a volume difference; the enclosed area is work.",
    [
      q(
        "On the conventional left ventricular pressure–volume plot, which quantity is on the horizontal axis?",
        [
          "Ventricular volume",
          "Volume is the x-coordinate in the stated convention.",
        ],
        [
          "Ventricular pressure",
          "Pressure is the y-coordinate in the stated convention.",
        ],
        [
          "Time since the previous beat alone",
          "Time advances around the loop but is not an axis.",
        ],
        [
          "Surface ECG voltage",
          "The loop is mechanical rather than a plot of electrical voltage.",
        ],
      ),
      q(
        "Which valve event ends filling and starts the model’s pressure rise at constant high volume?",
        [
          "Mitral valve closure",
          "It shuts the inlet before the aortic valve opens.",
        ],
        ["Aortic valve opening", "This allows ejection and changing volume."],
        ["Mitral valve opening", "This permits the next period of filling."],
        [
          "Aortic valve closure",
          "This precedes constant-volume relaxation at the smaller volume.",
        ],
      ),
      q(
        "What does the enclosed area of the normal loop represent?",
        [
          "External ventricular stroke work",
          "Integration of pressure with volume change gives work per cycle.",
        ],
        ["Stroke volume by itself", "Stroke volume is the horizontal span."],
        [
          "Heart rate",
          "The loop illustrates a cycle but the area does not measure its frequency.",
        ],
        [
          "Ejection fraction by itself",
          "A fraction is obtained by dividing stroke volume by end-diastolic volume.",
        ],
      ),
      q(
        "The rightmost and leftmost points are 138 and 56 mL. What is the volume span of the loop?",
        ["82 mL", "The horizontal span is 138 minus 56 mL."],
        ["56 mL", "That is the residual volume at the left edge."],
        ["138 mL", "That is the larger absolute volume at the right edge."],
        ["194 mL", "Adding the extremes does not give their span."],
      ),
      q(
        "A teaching loop traces a vertical line downward at its smallest volume; pressure then falls below left atrial pressure. Which transition should follow?",
        [
          "Mitral opening and rising ventricular volume",
          "The downward low-volume limb is relaxation; the new gradient allows filling.",
        ],
        [
          "Aortic opening and falling ventricular volume",
          "Ejection requires ventricular pressure above aortic pressure, not the low-pressure threshold stated.",
        ],
        [
          "Mitral closure and a new period of immobile valves at the same small volume",
          "At the end of relaxation the inlet opens rather than closes.",
        ],
        [
          "Aortic closure and rising pressure at the largest volume",
          "Aortic closure occurred before this limb, not after it.",
        ],
      ),
    ],
  ],
  [
    "CV19",
    "Coronary flow across the cardiac cycle",
    ["coronary", "coronaryDepth"],
    `Aortic pressure helps drive coronary flow, but the pressure outside vessels within contracting muscle matters too. The left ventricular wall squeezes intramyocardial vessels during systole, reducing forward flow in deeper layers relative to what an aortic pressure tracing alone might predict. During diastole, the wall relaxes and the reduction in compression allows much of the left ventricular arterial inflow. The subendocardium depends especially on this interval. This does not mean that every coronary segment stops flowing during systole, or that the right ventricle must show the same waveform. Its lower systolic pressure generally produces less compressive inhibition of flow than in the left ventricle. If pace rises, the duration of diastole can shorten; the resulting time available for perfusion is only one determinant of total coronary flow. Metabolic compensation and changes in vascular resistance are separate effects. In a model question, ask whether the changed condition affects driving pressure, compression or time.`,
    "Trap: A higher aortic pressure during systole does not mean deep left ventricular vessels get their greatest forward flow then.",
    [
      q(
        "During which phase does most forward arterial inflow to the left ventricular myocardium ordinarily occur?",
        ["Diastole", "Relaxation relieves intramyocardial compression."],
        [
          "Isovolumetric contraction only",
          "This is a rising-pressure phase with myocardial compression.",
        ],
        [
          "Peak ventricular ejection only",
          "Aortic pressure rises, but compression restricts deeper flow.",
        ],
        [
          "At the transition into isovolumetric contraction",
          "Beginning contraction increases compression rather than relieving it.",
        ],
      ),
      q(
        "What helps explain reduced deep left ventricular flow despite an increase in aortic pressure during systole?",
        [
          "Compression of vessels by contracting myocardium",
          "Extravascular compression counteracts the arterial driving pressure.",
        ],
        [
          "Closure of every coronary artery ostium by the aortic valve",
          "This is not the normal mechanism of phasic flow.",
        ],
        [
          "Disappearance of all blood in the aortic root",
          "Blood and arterial pressure persist.",
        ],
        [
          "A fixed interruption in the coronary sinus",
          "The phenomenon is cyclic and local myocardial compression explains it.",
        ],
      ),
      q(
        "Which region is especially dependent on diastolic perfusion in the left ventricle?",
        [
          "Subendocardium",
          "The deeper muscle experiences substantial systolic compression.",
        ],
        [
          "Outer pericardial sac",
          "The question concerns perfusion of myocardium.",
        ],
        [
          "Atrial septum exclusively",
          "It is not the deep left ventricular layer being tested.",
        ],
        [
          "Epicardial surface to the complete exclusion of deeper layers",
          "The surface can receive flow over more of the cycle than the deep layers.",
        ],
      ),
      q(
        "Why need the right ventricular coronary waveform not match the left ventricular one?",
        [
          "Right ventricular systolic compression is generally smaller",
          "Lower RV pressure produces less extravascular inhibition in the normal model.",
        ],
        [
          "The right ventricular myocardium has no arteries",
          "It has coronary arterial supply.",
        ],
        ["The right ventricle has no systole", "Both ventricles contract."],
        [
          "The right ventricle receives all its arterial inflow from the coronary sinus",
          "The coronary sinus is a venous collector.",
        ],
      ),
      q(
        "An isolated model reduces the time of low ventricular wall compression without adjusting resistance or driving pressure. Which region loses the most relevant perfusion opportunity?",
        [
          "Deep left ventricular myocardium",
          "The shortened relaxation interval particularly affects a region dependent on it.",
        ],
        [
          "Superficial left ventricular myocardium",
          "Superficial layers are less mechanically compressed and less dependent on diastole.",
        ],
        [
          "Right ventricular free-wall myocardium",
          "The normal right ventricle generally imposes less systolic compression.",
        ],
        [
          "Epicardial coronary conduit lumen",
          "The larger surface vessels need not have the same perfusion pattern as deep microvessels.",
        ],
      ),
    ],
  ],
  [
    "CV20",
    "Circulatory response to posture and dynamic exercise",
    ["posture", "dynamic", "pump"],
    `Standing and starting rhythmic exercise both perturb the circulation, but they are not the same experiment. Moving upright can shift blood into dependent regions. In a simplified passive tilt, this tends to reduce central filling and stroke volume initially. Reflex adjustments to cardiac rate and vascular tone help buffer the pressure change. Actively standing also recruits muscle contractions, so the detailed time course can differ from passive tilt. During sustained dynamic exercise in a typical healthy person, cardiac output rises to support higher demand, and the vascular beds in active skeletal muscle can dilate. Leg muscle contraction can assist venous return through the muscle pump. Local dilation in active tissue and changes in other vascular beds can occur at the same time; they are not evidence that every vessel behaves the same way. For a question comparing the two settings, look for the specified time window, whether the muscle pump is active, and whether the measurement describes one limb or the whole circulation.`,
    "Trap: Do not infer the behaviour of all vascular beds from a change in exercising muscle or infer active standing dynamics from passive tilt.",
    [
      q(
        "In the first moments of a simplified passive upright tilt, where does gravity shift some central blood volume?",
        [
          "Toward dependent regions",
          "Some blood pools in dependent vascular beds, reducing central filling.",
        ],
        [
          "Only toward the head",
          "The dependent direction in upright tilt is generally away from the head.",
        ],
        [
          "Toward the cardiac chambers",
          "Central filling initially tends to fall, not rise.",
        ],
        [
          "Uniformly into all vascular beds",
          "Hydrostatic pressure changes depend on height, so pooling is not uniform.",
        ],
      ),
      q(
        "In a healthy adult during sustained dynamic exercise, which overall change is expected compared with rest?",
        [
          "Increased cardiac output",
          "The heart pumps more blood per minute to support demand.",
        ],
        [
          "Decreased cardiac output despite rising demand",
          "During sustained healthy dynamic exercise, overall delivery typically rises.",
        ],
        [
          "Unchanged cardiac output with an obligatory drop in stroke volume",
          "Neither unchanged output nor a fall in stroke volume is required.",
        ],
        [
          "Identical flow increases in all vascular beds",
          "Changes in flow are regionally different.",
        ],
      ),
      q(
        "Which difference can make active standing differ from passive upward tilt?",
        [
          "Leg and trunk muscle contractions during active standing",
          "Voluntary movement adds a muscle component to the gravitational perturbation.",
        ],
        [
          "Elimination of dependent pooling during active standing",
          "Muscle contraction does not abolish the gravitational redistribution.",
        ],
        [
          "Exclusion of baroreflex compensation during passive tilt",
          "Passive tilt can still engage pressure-buffering reflexes.",
        ],
        [
          "Use of gravity only during active standing",
          "Gravity acts during both forms of postural change.",
        ],
      ),
      q(
        "Why can blood flow increase in an active muscle group during rhythmic exercise?",
        [
          "Skeletal muscle arterioles can dilate locally",
          "Lower regional resistance favours greater delivery to working tissue.",
        ],
        [
          "Active muscle arterioles raise local resistance",
          "For a fixed gradient, increased resistance would reduce flow.",
        ],
        [
          "Lower arterial pressure alone increases flow at constant venous pressure and resistance",
          "The resulting smaller pressure difference would reduce flow.",
        ],
        [
          "An increase in venous pressure alone raises the forward arterial-to-venous gradient",
          "The gradient would decrease if arterial pressure did not change.",
        ],
      ),
      q(
        "Two cycling simulations have the same cardiac output. In one, active-leg arterioles dilate and flow to that leg rises. What can be concluded without other measurements?",
        [
          "The leg receives a greater fraction of the unchanged total output",
          "At fixed total, greater regional flow means a greater share.",
        ],
        [
          "Total cardiac output must also have increased",
          "The simulation explicitly held output equal.",
        ],
        [
          "Every other bed must also receive a greater share",
          "Shares sum to the whole; an increased leg share cannot be matched everywhere.",
        ],
        [
          "Its venous valves must be incompetent",
          "There is no evidence about valve function from this redistribution.",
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
      scope:
        "foundational cardiovascular anatomy and physiology; not clinical guidance",
      anchors,
    };
    return [
      {
        kind: "note",
        tier: "B",
        body: { ...meta, itemId: id + "-N", title, note, reviewTrap },
      },
      ...questions.map(({ stem, choices }, i) => {
        const answerIndex = (n * 3 + i) % 4;
        const options = choices
          .slice(1)
          .map(([text, rationale]) => ({ text, rationale }));
        options.splice(answerIndex, 0, {
          text: choices[0][0],
          rationale: choices[0][1],
        });
        return {
          kind: "question",
          tier: "B",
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
