export const checkedOn = "2026-12-06";
const dm = (id) =>
  "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=" + id;
const e = (label, url, locator) => ({ label, url, locator });
export const evidence = {
  met: e(
    "DailyMed · Lopressor",
    "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=b5f4fed2-369c-4808-a682-8a5b8cfdbb4f",
    "§12.1 Mechanism of Action; relative beta-1 selectivity, clinical pharmacology only",
  ),
  carved: e(
    "DailyMed · Coreg",
    dm("07c619c6-4a0c-445e-94fa-664a54f68a39"),
    "§12.1 Mechanism of Action; nonselective beta and alpha-1 blockade",
  ),
  hypertension: e(
    "NCBI Bookshelf · Antihypertensive Medications",
    "https://www.ncbi.nlm.nih.gov/sites/books/NBK554579/",
    "Mechanism of Action by Drug Class; alpha and beta receptors, ACE/ARB distinction, sodium transporters",
  ),
  ace: e(
    "DailyMed · Lisinopril",
    dm("06862c94-103d-4b12-8a74-abf52cb42389"),
    "§12.1 Mechanism of Action; ACE, angiotensin II and kininase",
  ),
  arb: e(
    "NCBI Bookshelf · Angiotensin II Receptor Blockers",
    "https://www.ncbi.nlm.nih.gov/sites/books/NBK537027/?report=reader",
    "Mechanism of Action; AT1 signalling and ACE-independent blockade",
  ),
  renal: e(
    "NCBI Bookshelf · Therapeutic Uses of Diuretic Agents",
    "https://www.ncbi.nlm.nih.gov/books/NBK557838/?report=printable",
    "Mechanism of Action; NKCC2, NCC, amiloride/ENaC and aldosterone antagonist mechanisms",
  ),
  spiro: e(
    "FDA · Aldactazide prescribing information",
    "https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/012616s085lbl.pdf#page=2",
    "Clinical Pharmacology, Mechanism of action; spironolactone antagonizes aldosterone",
  ),
  aspirin: e(
    "ACCP evidence report · Antiplatelet Drugs",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC3278069/",
    "Aspirin: mechanism of action (COX-1 and TXA2); ADP receptor antagonists; mechanisms, not treatment recommendations",
  ),
  apix: e(
    "DailyMed · Eliquis",
    dm("33a9046a-41cc-46c1-becc-2ff4d7d71538"),
    "§12.1 Mechanism of Action; factor Xa vs direct platelet action",
  ),
  dab: e(
    "DailyMed · Dabigatran etexilate",
    dm("27e95caf-7938-ef8e-e063-6394a90a6a1a"),
    "§12.1 Mechanism of Action; direct thrombin inhibition",
  ),
  rhythm: e(
    "JCS/JHRS · Guideline on Pharmacotherapy of Cardiac Arrhythmias",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC9745564/",
    "Section II, Classification of Antiarrhythmic Drugs; simplified Vaughan Williams families and limits",
  ),
  rhythm2: e(
    "NCBI Bookshelf · Antiarrhythmic Medications",
    "https://www.ncbi.nlm.nih.gov/books/NBK482322/",
    "Mechanism of Action, classes I through IV; dominant actions only",
  ),
  nitrate: e(
    "Primary ex vivo experiments · Mode of action of nitrates at the cellular level",
    "https://pubmed.ncbi.nlm.nih.gov/3026102/",
    "Abstract; calcium and cyclic GMP-dependent vascular smooth muscle relaxation",
  ),
  nitrate2: e(
    "NCBI Bookshelf · Nitrates",
    "https://www.ncbi.nlm.nih.gov/sites/books/NBK545149/",
    "Mechanism of Action; NO/cGMP cascade and venous capacitance",
  ),
  ccb: e(
    "NCBI Bookshelf · Calcium Channel Blockers",
    "https://www.ncbi.nlm.nih.gov/sites/books/NBK482473/?report=printable",
    "Mechanism of Action; L-type channel inhibition and subclass differences",
  ),
  statin: e(
    "DailyMed · Atorvastatin calcium",
    dm("e91c673d-c26c-4ff1-90d2-2b9d47a8d771"),
    "§12.1 Mechanism of Action; HMG-CoA reductase and hepatic LDL receptor uptake",
  ),
  lipid: e(
    "ACC · Nonstatin Therapies for LDL-Cholesterol Lowering",
    "https://www.jacc.org/doi/full/10.1016/j.jacc.2022.07.006",
    "Ezetimibe and PCSK9 monoclonal antibody mechanism entries; no clinical recommendations imported",
  ),
  ccs: e(
    "ESC · 2024 Chronic Coronary Syndromes guideline",
    "https://academic.oup.com/eurheartj/article/45/36/3415/7743115",
    "§2 Introduction and §3.1 Symptoms and signs; chronic presentations, diverse mechanisms",
  ),
  acs: e(
    "ACC/AHA · 2025 Acute Coronary Syndromes guideline",
    "https://www.ahajournals.org/doi/10.1161/CIR.0000000000001309",
    "§1.4 Scope and Figure 2; ACS categories and unstable angina",
  ),
  injury: e(
    "ACC expert consensus · Evaluation and disposition of acute chest pain",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC10691881/",
    "§5.7 Classification of Myocardial Injury and Infarction; injury/ischemia criteria without numerical cutoffs",
  ),
  hf: e(
    "AHA/ACC/HFSA · Heart Failure guideline",
    "https://www.jacc.org/doi/full/10.1016/j.jacc.2021.12.012",
    "§2.1 Definition; §2.2 Classification by LVEF and evidence of raised filling pressures",
  ),
  ef: e(
    "American Heart Association · Ejection Fraction",
    "https://www.heart.org/en/health-topics/heart-failure/diagnosing-heart-failure/ejection-fraction-heart-failure-measurement",
    "What does ejection fraction measure?; fraction of filled LV ejected, preserved EF can occur in HF",
  ),
  shock: e(
    "ESICM · Consensus on circulatory shock and hemodynamic monitoring",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC4239778/",
    "Definitions, Aetiology, and diagnostic examples; four mechanisms, clinical context and mixed patterns",
  ),
  pressure: e(
    "Intensive Care Medicine · Management of circulatory shock and hypotension",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC9297179/",
    "Hypotension and circulatory shock; occult hypoperfusion and overlapping causes",
  ),
};
const q = (stem, ...choices) => ({ stem, choices });
export const concepts = [
  [
    "CV31",
    "Autonomic cardiovascular drug mechanisms",
    ["met", "carved", "hypertension"],
    `Trace the receptor before naming the effect. Cardiac beta-1 stimulation supports faster pacemaker firing and stronger contraction; beta-1 blockade blunts these effects. The kidney provides another route: beta-1 stimulation of juxtaglomerular cells promotes renin release, so blockade can remove part of that signal. Arteriolar alpha-1 activation supports smooth muscle contraction; an alpha-1 antagonist can reduce that tone. A drug can act on more than one receptor family. Metoprolol preferentially blocks beta-1 over beta-2 receptors, but preferential is not exclusive. Carvedilol blocks beta receptors nonselectively and also blocks alpha-1 receptors. Do not assume the blood pressure response to either drug follows only from a change in pulse rate: vessel resistance and reflex responses can also change. In a teaching experiment, isolated heart tissue isolates cardiac effects; a vascular ring and a renal preparation answer different questions. In an intact person the effects occur together and the resulting pattern is not proof of a particular receptor target. Mechanism maps are not medication-selection advice.`,
    "Relative beta-1 selectivity does not mean beta-2 effects are impossible.",
    [
      q(
        "A beta-1 antagonist removes sympathetic drive from the isolated sinoatrial node. Which direct effect fits?",
        [
          "Slower pacemaker firing",
          "The beta-1-mediated chronotropic stimulus is blunted.",
        ],
        [
          "Stronger alpha-1 constriction",
          "An isolated node has no arteriolar response to measure.",
        ],
        [
          "Direct block of the platelet ADP receptor",
          "Platelet P2Y12 is separate from cardiac beta-1 signalling.",
        ],
        [
          "Increased beta-1 signalling",
          "An antagonist reduces activation by the agonist.",
        ],
      ),
      q(
        "Which renal signal can decrease when beta-1 stimulation of juxtaglomerular cells is blocked?",
        ["Renin release", "Renin secretion has a beta-1-dependent component."],
        [
          "Glomerular albumin synthesis",
          "Albumin is not synthesized by the glomerulus.",
        ],
        [
          "Activation of platelet COX-1",
          "COX-1 is not the renal signalling step described.",
        ],
        [
          "Angiotensin receptor number by direct competitive binding",
          "Beta-1 antagonism does not competitively block AT1.",
        ],
      ),
      q(
        "An arteriole is constricted by a selective alpha-1 stimulus. What does a direct alpha-1 antagonist do in that preparation?",
        [
          "Attenuates the contraction",
          "The target mediates part of smooth muscle constriction.",
        ],
        [
          "Activates the same receptor more strongly",
          "Antagonism does not increase receptor activation.",
        ],
        [
          "Suppresses cholesterol absorption directly",
          "Intestinal cholesterol transport is not involved.",
        ],
        [
          "Prevents endogenous angiotensin formation by blocking ACE",
          "ACE is a different molecular target.",
        ],
      ),
      q(
        "Which contrast between metoprolol and carvedilol is accurate?",
        [
          "Metoprolol is relatively beta-1 selective; carvedilol adds alpha-1 blockade to nonselective beta blockade",
          "The labels distinguish these receptor profiles.",
        ],
        [
          "Both act only at alpha-1 receptors",
          "Both have beta-blocking actions.",
        ],
        [
          "Carvedilol has no beta action",
          "Its action includes nonselective beta blockade.",
        ],
        [
          "Metoprolol exclusively blocks beta-2",
          "Its preference is for beta-1 and is relative.",
        ],
      ),
      q(
        "A compound blunts an adrenergic rise in rate in isolated heart tissue and reduces alpha-1-stimulated contraction in an isolated artery. Which target combination can explain both direct observations?",
        [
          "Cardiac beta-1 and vascular alpha-1 blockade",
          "The two assays probe different receptors.",
        ],
        [
          "Pure beta-1 blockade in both preparations",
          "That alone does not explain direct block of alpha-1 stimulation.",
        ],
        [
          "AT1 blockade in both preparations",
          "Neither preparation is driven by angiotensin II in the prompt.",
        ],
        [
          "Vascular alpha-1 blockade alone",
          "This accounts for the ring but not the isolated cardiac beta response.",
        ],
      ),
    ],
  ],
  [
    "CV32",
    "Renin–angiotensin drug mechanisms",
    ["ace", "arb", "hypertension"],
    `A pathway diagram separates enzymes from receptors. Renin acts upstream to generate angiotensin I from angiotensinogen. Angiotensin-converting enzyme then converts angiotensin I to angiotensin II; ACE also contributes to bradykinin breakdown. Angiotensin II acting through the AT1 receptor supports vasoconstriction and aldosterone release. An ACE inhibitor interrupts the conversion step and reduces bradykinin degradation by ACE. An angiotensin receptor blocker instead interrupts signalling at AT1. It does not directly block the converting enzyme or inhibit its bradykinin-degrading activity. These are different ways to reduce part of the same downstream signal. In an isolated model, providing angiotensin II bypasses an upstream conversion block but not a receptor block directed at the responding AT1 receptor. In real physiology, feedback can change concentrations and angiotensin II can be formed by routes other than ACE, so do not confuse pathway position with a guaranteed laboratory concentration. This diagram helps explain mechanism differences; it does not establish which agent to use or imply two pathway blockers should be combined.`,
    "Do not equate reduced AT1 signalling with direct inhibition of ACE or of bradykinin breakdown.",
    [
      q(
        "Which reaction is directly impeded by lisinopril in the simplified chain?",
        [
          "Angiotensin I to angiotensin II via ACE",
          "Lisinopril directly inhibits the converting enzyme.",
        ],
        [
          "Angiotensinogen to angiotensin I via renin",
          "That is the upstream renin reaction.",
        ],
        [
          "Binding of ADP to platelet P2Y12",
          "The platelet receptor is unrelated to ACE.",
        ],
        ["Cholesterol reuptake by NPC1L1", "NPC1L1 is an intestinal target."],
      ),
      q(
        "Which protein receives the angiotensin II signal blocked by an ARB?",
        ["AT1 receptor", "ARBs antagonize AT1-mediated effects."],
        [
          "Angiotensin-converting enzyme",
          "ACE is the enzyme targeted by ACE inhibitors.",
        ],
        [
          "Epithelial sodium channel",
          "ENaC is a channel targeted directly by amiloride.",
        ],
        [
          "Cardiac beta-1 receptor",
          "This receptor transmits adrenergic rather than angiotensin signalling.",
        ],
      ),
      q(
        "Why can ACE inhibition affect bradykinin even though bradykinin is not angiotensin I?",
        [
          "ACE also helps degrade bradykinin",
          "One enzyme acts on different peptides.",
        ],
        [
          "AT1 converts bradykinin to angiotensin II",
          "AT1 is a receptor, not that converting enzyme.",
        ],
        [
          "Renin directly blocks bradykinin receptors",
          "That is not the cleavage step in this pathway.",
        ],
        [
          "Both molecules bind to factor Xa",
          "Factor Xa belongs to coagulation.",
        ],
      ),
      q(
        "In the pathway, what downstream responses can follow AT1 activation?",
        [
          "Vasoconstriction and support for aldosterone secretion",
          "Both are expected effects of the receptor signal.",
        ],
        [
          "Block of renin synthesis by direct molecular binding to renin",
          "AT1 activation does not directly bind and inhibit renin.",
        ],
        [
          "Intestinal cholesterol uptake and platelet COX acetylation",
          "Neither is a direct AT1 pathway response.",
        ],
        [
          "Aldosterone receptor blockade",
          "AT1 stimulation supports aldosterone secretion rather than antagonizing the mineralocorticoid receptor.",
        ],
      ),
      q(
        "A teaching device makes no angiotensin II endogenously. Its arterial ring contracts only by AT1 when angiotensin II is added. Which blocker can still attenuate this response?",
        [
          "The AT1 antagonist",
          "The added product bypasses synthesis but still needs the receptor.",
        ],
        [
          "The ACE inhibitor solely by blocking conversion of angiotensin I",
          "The prompt already supplies angiotensin II.",
        ],
        [
          "A renin inhibitor solely by blocking angiotensin I formation",
          "There is no need to make angiotensin I in this assay.",
        ],
        [
          "A P2Y12 inhibitor solely by reducing platelet activation",
          "The ring response is an AT1 response without a platelet step.",
        ],
      ),
    ],
  ],
  [
    "CV33",
    "Diuretic sites and mechanisms",
    ["renal", "spiro", "hypertension"],
    `Follow the nephron from the loop of Henle toward the collecting duct. Loop diuretics inhibit NKCC2 on the luminal side of the thick ascending limb, reducing coupled movement of sodium, potassium and chloride into those cells. In the distal convoluted tubule, thiazide drugs inhibit the sodium-chloride cotransporter NCC instead. These transport proteins are easy to mix up because both handle sodium and chloride. Farther downstream, the epithelial sodium channel ENaC permits sodium entry into principal cells. Amiloride directly reduces that entry by blocking ENaC. Spironolactone acts at the mineralocorticoid receptor, disrupting aldosterone signalling rather than plugging ENaC. Both downstream examples can spare potassium relative to agents that increase sodium delivery to this segment, but they do so via different molecular targets and do not make potassium changes predictable in an individual. Map the site, transporter and type of interference separately. These summaries describe renal mechanisms only. They do not choose a drug for an individual, predict dose equivalence, or provide an electrolyte-management rule.`,
    "Amiloride and spironolactone are both potassium-sparing examples but do not share a direct target.",
    [
      q(
        "Where does loop-diuretic blockade of NKCC2 principally occur?",
        [
          "Thick ascending limb",
          "The luminal transporter at this location is a loop target.",
        ],
        [
          "Early distal convoluted tubule",
          "NCC, not loop NKCC2, is the classic target there.",
        ],
        ["Glomerular capillary lumen", "The target is in tubular epithelium."],
        [
          "Collecting duct mineralocorticoid receptor",
          "This is a distinct downstream target.",
        ],
      ),
      q(
        "An experiment selectively blocks sodium–chloride cotransport through NCC. Which family does this model?",
        ["Thiazides", "That family inhibits distal convoluted tubule NCC."],
        ["Loop diuretics", "Their defining target in this map is NKCC2."],
        [
          "Mineralocorticoid antagonists",
          "They inhibit receptor signalling rather than NCC directly.",
        ],
        [
          "ENaC blockers",
          "ENaC admits sodium rather than cotransporting sodium and chloride.",
        ],
      ),
      q(
        "Which target best explains a rapid direct action of amiloride on sodium entry into a collecting duct principal cell?",
        ["Apical ENaC", "Amiloride blocks the epithelial sodium channel."],
        ["L-type calcium channel", "That is a distinct channel."],
        [
          "NKCC2 in the thick ascending limb",
          "The named cell and direct target are different.",
        ],
        [
          "AT1 receptor",
          "The action is channel blockade, not angiotensin receptor antagonism.",
        ],
      ),
      q(
        "Which mechanism belongs to spironolactone in this model?",
        [
          "Mineralocorticoid receptor antagonism",
          "It blunts aldosterone-mediated effects on distal sodium handling.",
        ],
        [
          "Direct renal ENaC pore blockade",
          "That is the mechanism of amiloride.",
        ],
        [
          "Direct inhibition of ACE",
          "ACE inhibitors act on peptide conversion.",
        ],
        ["Direct inhibition of NCC", "Thiazides are the NCC blockers."],
      ),
      q(
        "A principal-cell model has surface ENaC that no longer responds to aldosterone signalling. Which intervention still has a clearly defined direct channel target?",
        [
          "Amiloride",
          "The specified channel is present even without aldosterone responsiveness.",
        ],
        [
          "Spironolactone solely through blocking aldosterone signalling",
          "That route cannot modulate the channels in this model.",
        ],
        [
          "A thiazide by inhibiting NCC in this principal cell",
          "NCC is assigned to a different segment in this model.",
        ],
        [
          "A loop drug solely through NKCC2 in this cell",
          "The question isolates ENaC and does not include the upstream loop segment.",
        ],
      ),
    ],
  ],
  [
    "CV34",
    "Antiplatelet versus anticoagulant mechanisms",
    ["aspirin", "apix", "dab"],
    `Platelets and coagulation reinforce one another, but the most useful first question is which molecular target a drug acts on directly. Aspirin irreversibly inhibits platelet COX-1 and reduces synthesis of thromboxane A2, which normally helps amplify platelet activation. A P2Y12 antagonist instead blocks signalling by ADP at a platelet receptor. Both mechanisms act on platelet activation, but they intervene at different steps. Apixaban directly inhibits activated factor X, reducing the generation of thrombin. Dabigatran directly inhibits thrombin. These two drugs are anticoagulants rather than direct blockers of the platelet pathways already named. The distinction is not an absolute separation of biological processes: thrombin can activate platelets, so reducing thrombin generation can alter thrombin-dependent platelet responses indirectly. A platelet-only assay driven by ADP is therefore not interchangeable with a plasma assay designed to measure thrombin generation. Clinical indications and consequences depend on more than this classification. Mechanism categories should not be used as instructions for starting, substituting or combining agents.`,
    "Direct target and downstream effect are different: suppressing thrombin can affect platelets without directly blocking platelet P2Y12.",
    [
      q(
        "A platelet preparation makes less thromboxane A2 after irreversible COX-1 inhibition. Which drug fits?",
        ["Aspirin", "Platelet COX-1 is its direct target in this pathway."],
        ["Apixaban", "It directly inhibits coagulation factor Xa."],
        ["Dabigatran", "It directly inhibits thrombin."],
        [
          "A P2Y12 antagonist",
          "Its defining action is blocking the platelet ADP receptor.",
        ],
      ),
      q(
        "Which pathway does a P2Y12 antagonist interrupt most directly?",
        ["ADP signalling in platelets", "P2Y12 is a platelet ADP receptor."],
        [
          "Endothelial cGMP formation after nitric oxide",
          "This is a vascular smooth muscle pathway.",
        ],
        [
          "Thrombin enzyme function",
          "This is the direct target of dabigatran.",
        ],
        [
          "Activated factor X catalytic activity",
          "Factor Xa is a distinct anticoagulant target.",
        ],
      ),
      q(
        "Which drug directly inhibits factor Xa upstream of thrombin generation?",
        ["Apixaban", "Inhibiting Xa reduces downstream thrombin generation."],
        ["Aspirin", "Its platelet action is through COX-1."],
        ["Dabigatran", "It inhibits thrombin rather than Xa directly."],
        ["A P2Y12 antagonist", "Its target is on platelets."],
      ),
      q(
        "A cell-free experiment adds active thrombin and bypasses thrombin generation. Which drug has the listed direct target in this setup?",
        ["Dabigatran", "It can inhibit active thrombin directly."],
        [
          "Apixaban acting through factor Xa",
          "The experiment supplies thrombin without using Xa.",
        ],
        [
          "Aspirin acting through platelet COX-1",
          "There are no platelets in the experiment.",
        ],
        [
          "Clopidogrel acting through platelet P2Y12",
          "No platelet ADP pathway is present.",
        ],
      ),
      q(
        "A drug reduces thrombin generation in plasma and thrombin-dependent platelet activation downstream. Isolated platelets still respond normally to ADP. Which mechanism fits this pattern?",
        [
          "Inhibiting Xa upstream of thrombin",
          "Less generated thrombin can reduce its downstream platelet stimulus.",
        ],
        [
          "Direct P2Y12 blockade alone",
          "This should change the isolated ADP response rather than the coagulation target.",
        ],
        [
          "Selective platelet COX-1 blockade alone",
          "That does not directly inhibit plasma factor Xa.",
        ],
        [
          "Enhanced thrombin generation",
          "It predicts the opposite change in the plasma assay.",
        ],
      ),
    ],
  ],
  [
    "CV35",
    "Antiarrhythmic mechanism families",
    ["rhythm", "rhythm2", "ccb"],
    `The conventional Vaughan Williams classes are a useful map of predominant electrophysiologic actions, not complete descriptions of individual drugs. Class I drugs interfere with fast sodium channels, which contribute to the rapid depolarizing upstroke in working ventricular muscle and other fast-response tissues. Class II denotes beta blockade; removing adrenergic stimulation can slow the pacemaker and nodal conduction. Class III principally prolongs repolarization through effects on potassium currents in the conventional classification. Class IV refers to nondihydropyridine calcium channel blockade in this context; L-type calcium current is important in atrioventricular nodal conduction. Compare where the action is measured before deciding which current best fits. A ventricular upstroke recording and an AV nodal conduction recording do not represent the same tissue property. Some drugs have several effects and a single class does not predict their complete response or safety. This classification provides mechanistic vocabulary and cannot by itself tell you which drug to use for a rhythm, how to administer it, or how to assess toxicity.`,
    "The classification denotes predominant mechanisms; ventricular fast upstroke and nodal calcium-dependent conduction are not interchangeable.",
    [
      q(
        "Which current is the primary defining target of conventional class I antiarrhythmics?",
        ["Fast sodium current", "Class I agents inhibit fast sodium channels."],
        ["Adrenergic beta receptor signalling", "That is the class II family."],
        [
          "Only outward potassium currents",
          "That action is most associated with class III.",
        ],
        [
          "Only L-type calcium current at the AV node",
          "This describes the class IV nodal mechanism.",
        ],
      ),
      q(
        "A rhythm-modifying drug mainly reduces adrenergic drive by antagonizing beta receptors. Which conventional group fits?",
        ["Class II", "Beta blockade defines this class."],
        ["Class I", "This class targets fast sodium channels."],
        ["Class III", "The dominant conventional action is on repolarization."],
        [
          "Class IV",
          "Nondihydropyridine calcium channel blockers are placed here.",
        ],
      ),
      q(
        "In ventricular tissue, inhibition of a major outward potassium current delays repolarization. Which conventional class most closely matches the stated predominant action?",
        [
          "Class III",
          "Delayed repolarization is the classic effect of this group.",
        ],
        [
          "Class II",
          "The prompt describes current blockade, not beta receptor antagonism.",
        ],
        ["Class I", "Its defining target is fast sodium current."],
        ["Class IV", "L-type calcium blockade is the stated class IV action."],
      ),
      q(
        "Which mechanism explains class IV slowing of atrioventricular nodal conduction?",
        [
          "Inhibiting L-type calcium entry",
          "Nodal conduction depends on this current.",
        ],
        [
          "Accelerating the same inward calcium current",
          "This opposes the named blockade.",
        ],
        [
          "Inhibiting intestinal cholesterol entry",
          "This would not explain a direct nodal effect.",
        ],
        [
          "Reducing thrombin through factor Xa blockade",
          "That target is outside the electrophysiologic pathway.",
        ],
      ),
      q(
        "In a paired isolated experiment, a drug markedly reduces the fast ventricular upstroke but does not preferentially slow an isolated AV node. Which map is most consistent with those stated effects?",
        [
          "Predominant fast sodium-channel blockade, class I",
          "Fast-response ventricular tissue uses sodium for its rapid upstroke.",
        ],
        [
          "Predominant nodal L-type calcium blockade, class IV",
          "That would primarily fit the nodal preparation.",
        ],
        [
          "Predominant potassium-current blockade, class III",
          "The observed effect is on the fast upstroke, not delayed repolarization.",
        ],
        [
          "Predominant beta blockade, class II",
          "The described direct upstroke effect is not explained by beta antagonism alone.",
        ],
      ),
    ],
  ],
  [
    "CV36",
    "Vascular smooth-muscle drug mechanisms",
    ["nitrate", "nitrate2", "ccb"],
    `Two routes to relaxation illustrate why a class name is not a vascular profile. Organic nitrate bioactivation generates nitric oxide-related signalling that activates soluble guanylyl cyclase and increases cyclic GMP in smooth muscle. One important consequence is relaxation of capacitance vessels. Greater venous capacitance can decrease filling of the ventricle and therefore reduce preload; the effect is not a claim that nitrates never act on arterial vessels. Dihydropyridine calcium channel blockers instead inhibit L-type calcium entry and tend to have a prominent arteriolar effect. Decreasing resistance vessel tone can reduce arterial resistance and hence part of the load against which the heart ejects. Nondihydropyridine calcium channel blockers also affect cardiac conduction and should not be assumed to share the same relative vascular selectivity. When interpreting a diagram, label the changed compartment before choosing a load: a compliant venous reservoir affects filling, whereas resistance vessels affect ventricular ejection load. Actual blood pressure and pulse reflect integrated responses. The distinctions explain targets and are not instructions for using the drugs.`,
    "Venous capacitance primarily changes filling in the model; arteriolar resistance more directly changes ejection load.",
    [
      q(
        "Which intracellular second messenger rises downstream of nitrate-related activation of soluble guanylyl cyclase?",
        ["Cyclic GMP", "Guanylyl cyclase forms cGMP."],
        [
          "Thromboxane A2",
          "This is a platelet mediator, not the product of guanylyl cyclase.",
        ],
        ["Angiotensin II", "This is a peptide in a different pathway."],
        [
          "ADP at platelet P2Y12",
          "This is not the product of soluble guanylyl cyclase.",
        ],
      ),
      q(
        "A model enlarges the capacitance of the systemic venous reservoir while total blood volume is unchanged. Which ventricular variable can fall as less blood returns?",
        ["Preload", "Less central filling can reduce diastolic load."],
        [
          "Ejection fraction by definition",
          "Ejection fraction is a ratio and is not fixed by this change alone.",
        ],
        [
          "Heart rate as a necessary direct effect",
          "The model changes capacitance, not pacemaker rate.",
        ],
        [
          "Systemic vascular resistance as the only direct target",
          "Venous capacitance is not identical to arteriolar resistance.",
        ],
      ),
      q(
        "Which direct action best explains the prominent arteriolar relaxation of a dihydropyridine?",
        [
          "Reduction in L-type calcium entry into vascular smooth muscle",
          "This reduces an inward signal that supports contraction.",
        ],
        [
          "Blockade of intestinal NPC1L1",
          "That influences cholesterol absorption.",
        ],
        ["Direct inhibition of thrombin", "This is a coagulation mechanism."],
        [
          "Release of nitric oxide as an organic nitrate",
          "This is a separate pharmacologic route.",
        ],
      ),
      q(
        "Which anatomical compartment is the better direct match for a decrease in resistance vessel tone?",
        [
          "Systemic arterioles",
          "Arterioles are the principal resistance vessels in the model.",
        ],
        [
          "Systemic venous reservoir alone",
          "It is discussed principally as a capacitance compartment.",
        ],
        [
          "Isolated sinoatrial node",
          "This is pacemaker tissue, not a resistance bed.",
        ],
        [
          "Ventricular cavity alone",
          "A chamber does not supply arteriolar tone.",
        ],
      ),
      q(
        "A simulator swaps treatment A for B: A mainly increases venous storage with little resistance change; B relaxes arterioles with little change in venous storage. What distinction should the report highlight?",
        [
          "A chiefly changes filling load; B chiefly changes arterial ejection load",
          "The simulator separates capacitance from resistance.",
        ],
        [
          "Both chiefly alter heart rate directly",
          "No direct chronotropic action is stated.",
        ],
        [
          "A chiefly changes arterial ejection load; B chiefly changes filling load",
          "That reverses the specified compartments.",
        ],
        [
          "Neither can affect cardiac load",
          "Both compartments interact with cardiac filling or ejection.",
        ],
      ),
    ],
  ],
  [
    "CV37",
    "Lipid-lowering mechanisms",
    ["statin", "lipid"],
    `Begin with a liver cell, an intestinal cell and a circulating LDL particle. These locations distinguish several common ways to lower LDL cholesterol. A statin inhibits HMG-CoA reductase, reducing cholesterol synthesis; the hepatic response includes increased LDL receptor expression and clearance of circulating LDL particles. Ezetimibe inhibits NPC1L1-mediated uptake at the small intestinal brush border, decreasing cholesterol absorption. It does not directly inhibit the hepatic synthesis enzyme. PCSK9 can direct LDL receptors toward degradation. An antibody against circulating PCSK9 can preserve the availability of hepatic LDL receptors for LDL clearance. This is a change in receptor availability rather than inhibition of NPC1L1. Similar changes in a measured LDL cholesterol concentration can therefore arise from interventions at very different steps. When reading a question, check whether it describes reduced synthesis, reduced entry from the gut, or reduced loss of a receptor that clears particles. These three labels do not encode comparative treatment effects, eligibility, doses or individual targets, which require a separate clinical decision.`,
    "Increasing LDL receptor availability is not synonymous with directly inhibiting the hepatic synthesis enzyme.",
    [
      q(
        "Which target defines the statin class?",
        [
          "HMG-CoA reductase",
          "Inhibition reduces endogenous cholesterol synthesis.",
        ],
        ["NPC1L1", "Ezetimibe targets intestinal NPC1L1."],
        ["PCSK9 directly", "The antibody class binds PCSK9."],
        ["Factor Xa", "This is a coagulation target."],
      ),
      q(
        "Where is the defining reduction in cholesterol uptake produced by ezetimibe?",
        [
          "Small intestinal brush border through NPC1L1",
          "The drug inhibits the intestinal transport pathway.",
        ],
        [
          "Ventricular nodal tissue through L-type channels",
          "The molecular pathway and location are different.",
        ],
        [
          "Hepatocyte through direct HMG-CoA reductase blockade",
          "That is the direct statin target.",
        ],
        [
          "Blood through direct thrombin blockade",
          "This is an anticoagulant mechanism.",
        ],
      ),
      q(
        "Why can an antibody that neutralizes circulating PCSK9 enhance LDL clearance?",
        [
          "More LDL receptors remain available on hepatocytes",
          "The antibody reduces PCSK9-mediated receptor loss.",
        ],
        [
          "It directly creates new circulating LDL particles",
          "That is not how receptor-mediated clearance increases.",
        ],
        [
          "It irreversibly inhibits intestinal COX-1",
          "The target is PCSK9 rather than COX-1.",
        ],
        [
          "It directly blocks NPC1L1-mediated absorption",
          "That mechanism belongs to ezetimibe.",
        ],
      ),
      q(
        "In a hepatocyte model exposed to a statin, which compensatory change helps lower circulating LDL in vivo?",
        [
          "More LDL receptor expression",
          "The hepatic response contributes to receptor-dependent clearance.",
        ],
        [
          "Loss of every LDL receptor",
          "That would impair the named clearance route.",
        ],
        [
          "Direct block of platelet ADP receptors",
          "This is outside lipid clearance.",
        ],
        [
          "Increased uptake of cholesterol into small intestinal cells",
          "That does not explain the specified hepatic response.",
        ],
      ),
      q(
        "In a two-compartment experiment, intestinal uptake is unchanged and hepatic cholesterol synthesis is unchanged. Cell-surface LDL receptors rise because fewer are degraded. Which mechanism fits?",
        [
          "Neutralizing circulating PCSK9",
          "It preserves available LDL receptors without directly blocking synthesis or absorption.",
        ],
        [
          "Direct inhibition of NPC1L1",
          "That would chiefly change intestinal uptake.",
        ],
        [
          "Direct inhibition of HMG-CoA reductase",
          "That would act on the synthesis pathway.",
        ],
        [
          "Inhibiting the remaining LDL receptors",
          "That would impair receptor-mediated uptake instead of preserving it.",
        ],
      ),
    ],
  ],
  [
    "CV38",
    "Stable versus acute ischaemic syndromes",
    ["ccs", "acs", "injury"],
    `A long-running, reproducible pattern of discomfort at similar exertion is a classic example used to teach stable angina, but chronic coronary syndromes encompass wider presentations and mechanisms. A new or changing pattern can instead lead clinicians to consider an acute coronary syndrome. The acute category includes unstable angina, NSTEMI and STEMI; they are not synonyms. Ischaemia describes an inadequate oxygen supply relative to myocardial needs. Myocardial injury involves elevated cardiac troponin, and a significant rise or fall supports an acute process. Acute injury alone does not establish infarction. The definition of myocardial infarction also requires evidence that ischaemia accounts for that injury. Unstable angina describes acute ischaemia without detectable acute myocardial necrosis under the relevant assessment. A single apparently reassuring observation is not a stand-alone rule for excluding an acute syndrome: timing, serial findings, examination and other evidence matter. These are separate logic steps for a learning exercise, not a self-triage checklist or a rule to decide whether symptoms need care.`,
    "An elevated or changing troponin is not, by itself, proof of myocardial infarction.",
    [
      q(
        "Which supplied pattern is the most classic illustration of stable exertional angina?",
        [
          "Similar discomfort after similar exertion over several months",
          "Reproducibility at a similar demand provides the classic stable pattern.",
        ],
        [
          "A new pattern of intense discomfort at rest",
          "The new rest pattern is not the classic stable exertional example.",
        ],
        [
          "A troponin rise with abrupt new ischaemic ECG changes",
          "That describes acute findings, not a stable pattern.",
        ],
        [
          "Any chest sensation with a single normal test",
          "A lone test cannot assign the mechanism or time course.",
        ],
      ),
      q(
        "A model reports a definite acute rise and fall of elevated troponin, but no evidence of myocardial ischaemia. Which label is supported by the given information?",
        [
          "Acute myocardial injury",
          "Troponin establishes injury; ischaemia would also be required for MI.",
        ],
        [
          "Definite myocardial infarction",
          "The ischaemic evidence needed for this label is absent.",
        ],
        [
          "Unstable angina by definition",
          "The prompt documents acute injury instead of ischaemia without detected acute necrosis.",
        ],
        [
          "Stable exertional angina",
          "The prompt does not supply an exertional pattern.",
        ],
      ),
      q(
        "Which extra category of evidence is needed to classify acute myocardial injury as infarction?",
        [
          "Acute myocardial ischaemia",
          "The definition couples acute injury with ischaemic evidence.",
        ],
        [
          "The person’s age alone",
          "Age can affect risk but does not establish ischaemia.",
        ],
        [
          "A positive serum lipid result alone",
          "A lipid result does not connect this injury to acute ischaemia.",
        ],
        [
          "A small LV cavity with normal filling",
          "This finding is not an ischaemia criterion.",
        ],
      ),
      q(
        "Which description distinguishes unstable angina from myocardial infarction in the simplified classification?",
        [
          "Acute ischaemia without detected acute myocardial necrosis",
          "The distinction is based on whether acute injury qualifying as infarction is present.",
        ],
        [
          "Chronic troponin elevation without ischaemia",
          "That is a different myocardial injury pattern.",
        ],
        [
          "Ischaemia with definite infarction",
          "This contradicts the intended distinction.",
        ],
        [
          "A predictably unchanged threshold for discomfort over years",
          "That is the classic stable teaching pattern.",
        ],
      ),
      q(
        "Three case summaries specify (1) stable exertional symptoms with no acute change, (2) a dynamic troponin elevation with no ischaemic evidence, and (3) a dynamic troponin elevation with new documented ischaemia. Which pair is best supported?",
        [
          "Case 2: acute injury; case 3: acute infarction",
          "Only case 3 supplies both acute injury and acute ischaemic evidence.",
        ],
        [
          "Cases 2 and 3: definite infarction",
          "Case 2 lacks the second required component.",
        ],
        [
          "Case 2: no injury; case 3: stable angina",
          "Both conclusions conflict with the acute changes provided.",
        ],
        [
          "Case 1: definite unstable angina; case 2: acute infarction",
          "Neither assigned label follows from the facts.",
        ],
      ),
    ],
  ],
  [
    "CV39",
    "Reduced versus preserved ejection fraction concepts",
    ["hf", "ef"],
    `Ejection fraction is a proportion: the stroke volume divided by the end-diastolic volume of the ventricle under consideration. A proportion is not a volume per beat or per minute. For example, ejecting sixty percent of a hundred millilitres yields sixty millilitres, whereas ejecting sixty percent of seventy millilitres yields forty-two. The same fraction does not imply the same stroke volume. Heart failure is a clinical syndrome, not simply a low number on an imaging report. The term heart failure with reduced ejection fraction describes one phenotype within that syndrome. With preserved ejection fraction, the fraction remains within the specified preserved range even though the clinical syndrome can be present. Objective evidence of higher filling pressures, at rest or when provoked, supports the diagnosis in an appropriate clinical setting. A credible assessment considers other causes of breathlessness or congestion as well. These examples are for understanding the numerator, denominator and clinical context; they do not supply diagnostic cutoffs, an individual diagnosis, or a treatment plan.`,
    "Preserved LVEF does not imply normal absolute stroke volume, normal filling pressure, or absence of heart failure.",
    [
      q(
        "Which expression calculates left ventricular ejection fraction?",
        [
          "Stroke volume divided by end-diastolic volume",
          "The denominator is the volume present just before ejection.",
        ],
        [
          "End-systolic volume divided by end-diastolic volume",
          "This is the residual fraction, not the ejected fraction.",
        ],
        ["Heart rate times stroke volume", "That calculates cardiac output."],
        ["End-diastolic volume alone", "The filling volume is not a fraction."],
      ),
      q(
        "An LV contains 150 mL at end diastole and 90 mL at end systole. What are its stroke volume and ejection fraction in this simplified model?",
        [
          "60 mL and 40%",
          "Subtract to obtain 60 mL; divide by 150 mL for the fraction.",
        ],
        ["90 mL and 60%", "That treats the retained volume as ejected volume."],
        ["150 mL and 60%", "The entire filling volume is not ejected."],
        ["60 mL and 67%", "That uses end-systolic volume as the denominator."],
      ),
      q(
        "Which finding can support the concept of HFpEF in an already compatible clinical setting?",
        [
          "Objective evidence of increased cardiac filling pressures with preserved LVEF",
          "A preserved fraction does not exclude abnormal filling.",
        ],
        [
          "A preserved fraction with no symptoms, signs, or other evidence",
          "The fraction alone does not establish the syndrome.",
        ],
        [
          "Reduced fraction as a defining feature",
          "The stated phenotype requires a preserved fraction.",
        ],
        [
          "A pulse reading without evidence of filling or ejection",
          "Pulse alone does not establish HFpEF.",
        ],
      ),
      q(
        "An imaging report documents a low ejection fraction without describing symptoms or clinical findings. Which conclusion is justified?",
        [
          "The measured ejection fraction is reduced; further clinical evidence is needed to characterize the syndrome",
          "An imaging number and a syndrome diagnosis are different statements.",
        ],
        [
          "That number alone establishes every heart failure phenotype",
          "Phenotyping requires the clinical context.",
        ],
        [
          "The low fraction proves a specific cause of ventricular dysfunction",
          "The fraction does not identify the cause.",
        ],
        [
          "The low fraction is exactly the stroke volume in mL",
          "One measure is a ratio and the other a volume.",
        ],
      ),
      q(
        "Two illustrative LVs both eject 50% of their filled volume. The first starts with 120 mL and the second with 70 mL. Which comparison is correct?",
        [
          "They eject 60 mL and 35 mL, respectively",
          "Equal fractions of unequal starting volumes yield unequal stroke volumes.",
        ],
        [
          "Each ejects exactly 50 mL",
          "A percentage cannot be read as an absolute volume.",
        ],
        [
          "The second ejects more than the first",
          "It begins with less volume at the same fraction.",
        ],
        [
          "Their filling pressures must be identical",
          "Fraction and starting volume do not determine pressures without additional information.",
        ],
      ),
    ],
  ],
  [
    "CV40",
    "Haemodynamic patterns of shock",
    ["shock", "pressure"],
    `Shock is failure of the circulation to support adequate tissue perfusion and oxygen use. Blood pressure matters, but pressure and effective tissue perfusion are not interchangeable. The four teaching patterns ask what chiefly limits circulation. In hypovolaemic shock, inadequate circulating volume limits filling. In cardiogenic shock, the heart cannot pump effectively enough. In obstructive shock, a mechanical constraint impedes filling or forward flow despite the possibility of a functioning pump. Distributive shock features loss of appropriate vascular tone and poor distribution of blood flow. Systemic resistance can be low, and overall cardiac output can be preserved or elevated in some cases. A high or preserved output is not proof of adequate tissue perfusion. Conversely, a temporarily maintained pressure does not exclude occult hypoperfusion. Patterns overlap: an illness can combine reduced volume, impaired pumping and vasodilation, and findings change as the illness evolves. Examine the context rather than classifying an individual from a single blood pressure, filling-pressure estimate or temperature. This conceptual model does not specify emergency assessment or treatment.`,
    "The four patterns are mechanistic categories, not mutually exclusive diagnoses or a substitute for assessing perfusion.",
    [
      q(
        "After a large experimental loss of circulating volume, filling and output fall with no pump damage or anatomical blockage. Which teaching pattern fits?",
        [
          "Hypovolaemic",
          "The limited circulating volume accounts for the filling deficit.",
        ],
        ["Cardiogenic", "No primary pump dysfunction is stated."],
        ["Obstructive", "No mechanical barrier is present."],
        [
          "Distributive",
          "Loss of vascular tone is not the stated primary mechanism.",
        ],
      ),
      q(
        "An isolated pump develops profound contractile failure with adequate circuit volume and unobstructed flow paths. Which mechanism best fits the low output?",
        ["Cardiogenic", "The primary failure is in the pump."],
        ["Hypovolaemic", "The model stipulates adequate circuit volume."],
        ["Obstructive", "The circuit has no flow barrier."],
        [
          "Distributive",
          "The prompt does not specify maladaptive vascular tone.",
        ],
      ),
      q(
        "A mechanical barrier sharply restricts forward flow while primary myocardial contraction remains initially intact. Which label best describes the barrier’s contribution?",
        [
          "Obstructive",
          "An external limitation to filling or forward flow defines obstruction.",
        ],
        [
          "Cardiogenic from reduced contractility",
          "Primary contractility is specified as intact.",
        ],
        [
          "Hypovolaemic solely from lost blood",
          "The prompt specifies a barrier rather than loss of volume.",
        ],
        [
          "Distributive solely from low systemic resistance",
          "The flow limitation is mechanical, not loss of vascular tone.",
        ],
      ),
      q(
        "Which pattern can combine abnormally low systemic resistance with high measured cardiac output and yet still have poor tissue perfusion?",
        [
          "Distributive",
          "Overall output can be high despite ineffective distribution.",
        ],
        [
          "Pure hypovolaemic from insufficient circulating volume",
          "This usually limits filling and output in the simple model.",
        ],
        [
          "Pure cardiogenic from severely ineffective pumping",
          "This typically lowers output in the simple model.",
        ],
        [
          "Pure obstructive from a fixed mechanical barrier",
          "This usually limits forward flow rather than raising it.",
        ],
      ),
      q(
        "A model maintains arterial pressure by raising vascular resistance after cardiac output falls. Independent measurements show inadequate tissue perfusion. What follows?",
        [
          "Maintained pressure does not exclude shock",
          "Compensatory resistance can preserve pressure despite inadequate effective perfusion.",
        ],
        [
          "Shock is excluded whenever pressure is maintained",
          "This ignores the independent tissue perfusion data.",
        ],
        [
          "High resistance itself proves distributive shock",
          "The typical distributive model starts with loss of appropriate tone.",
        ],
        [
          "The model establishes a particular clinical treatment",
          "A conceptual pressure-flow observation cannot prescribe management.",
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
        "Cardiovascular mechanism teaching; not dosing, clinical diagnosis or management. Medical review and risk-tier confirmation required.",
      anchors,
    };
    // Provisional high-risk classification is deliberately conservative; the lead must confirm.
    return [
      {
        kind: "note",
        tier: "A",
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
          tier: "A",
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
