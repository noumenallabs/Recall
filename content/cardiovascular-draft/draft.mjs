const open = "https://openstax.org/books/anatomy-and-physiology-2e/pages/";
export const evidence = {
  flow: {
    label: "NIH/NHLBI · How blood flows through the heart",
    url: "https://www.nhlbi.nih.gov/health/heart/blood-flow",
    locator: "Blood flow through chambers, valves and vessels",
  },
  anatomy: {
    label: "NIH/NHLBI · What the heart looks like",
    url: "https://www.nhlbi.nih.gov/health/heart/anatomy",
    locator: "Chambers and valves",
  },
  beats: {
    label: "NIH/NHLBI · How the heart beats",
    url: "https://www.nhlbi.nih.gov/health/heart/heart-beats",
    locator: "Electrical activity",
  },
  cycle: {
    label: "OpenStax A&P 2e · §19.3 Cardiac cycle",
    url: open + "19-3-cardiac-cycle",
    locator: "Ventricular systole, ventricular diastole, heart sounds",
  },
  electrical: {
    label: "OpenStax A&P 2e · §19.2 Electrical activity",
    url: open + "19-2-cardiac-muscle-and-electrical-activity",
    locator: "Conduction system, electrocardiogram",
  },
  pump: {
    label: "OpenStax A&P 2e · §19.4 Cardiac physiology",
    url: open + "19-4-cardiac-physiology",
    locator:
      "Cardiac output, stroke volume, ejection fraction, preload/afterload",
  },
  starling: {
    label: "J Physiol · Cardiac efficiency and Starling’s Law of the Heart",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9826111/",
    locator:
      "Original isolated muscle model; preload and length-dependent activation",
  },
  aha: {
    label: "American Heart Association · Ejection fraction",
    url: "https://www.heart.org/en/health-topics/heart-failure/diagnosing-heart-failure/ejection-fraction-heart-failure-measurement",
    locator: "Definition only; no clinical ranges or decisions used",
  },
  pressure: {
    label: "OpenStax A&P 2e · §20.2 Blood flow, pressure and resistance",
    url: open + "20-2-blood-flow-blood-pressure-and-resistance",
    locator: "Pulse pressure, mean arterial pressure, Poiseuille model",
  },
  vessels: {
    label: "OpenStax A&P 2e · §20.1 Vessel structure and function",
    url: open + "20-1-structure-and-function-of-blood-vessels",
    locator: "Arteries, arterioles and capillaries",
  },
  reflex: {
    label: "OpenStax A&P 2e · §20.4 Vascular regulation",
    url: open + "20-4-homeostatic-regulation-of-the-vascular-system",
    locator:
      "Baroreceptor Reflexes: firing and autonomic direction only; not the aortic-sinus anatomy wording",
  },
  human: {
    label:
      "Human Investigations into the Arterial and Cardiopulmonary Baroreflexes during Exercise",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3253263/",
    locator:
      "Arterial baroreflex anatomy and core direction; references original human studies",
  },
};
const q = (stem, correct, choices, rationales) => ({
  stem,
  answerIndex: correct,
  options: choices.map((text, i) => ({ text, rationale: rationales[i] })),
});
export const concepts = [
  [
    "CV01",
    "Pulmonary and systemic circuits",
    ["flow", "anatomy"],
    "Track the circuit from its pump rather than by blood colour. The right ventricle sends blood through the pulmonary outflow to the lungs, and the pulmonary veins return blood to the left atrium. The left ventricle drives the systemic circuit through the aorta; systemic venous return reaches the right atrium. The words artery and vein describe the direction of travel relative to the heart, not how much oxygen the blood carries. The pulmonary artery and pulmonary veins are useful counterexamples to the shortcut that arteries always carry oxygen-rich blood.",
    "Trap: The lungs return blood to an atrium, not directly to a ventricle.",
    [
      q(
        "A tracer has just passed from lung capillaries into a pulmonary vein. Which chamber receives it next?",
        1,
        ["Right atrium", "Left atrium", "Right ventricle", "Left ventricle"],
        [
          "Receives systemic rather than pulmonary venous return.",
          "Pulmonary veins empty into the left atrium.",
          "Receives blood from the right atrium.",
          "Receives that tracer after it crosses the mitral valve.",
        ],
      ),
      q(
        "A vessel carries relatively oxygen-poor blood away from the right ventricle toward the lungs. Which structure is it?",
        2,
        ["Aorta", "Inferior vena cava", "Pulmonary trunk", "Pulmonary vein"],
        [
          "Carries left ventricular output to the systemic circuit.",
          "Returns systemic blood toward the right atrium.",
          "Conducts right ventricular output toward the pulmonary arteries.",
          "Returns blood from the lungs toward the left atrium.",
        ],
      ),
      q(
        "In a simplified intact heart, where does a tracer in the aorta go before it reaches the right heart?",
        0,
        [
          "Systemic tissues and veins",
          "Pulmonary veins and left atrium",
          "Pulmonary trunk and lungs",
          "Left ventricle via the mitral valve",
        ],
        [
          "Aortic output traverses systemic vascular beds before venous return.",
          "This describes return from the lungs.",
          "This belongs to the right ventricular outflow route.",
          "The mitral valve does not connect the aorta and left ventricle.",
        ],
      ),
    ],
  ],
  [
    "CV02",
    "Valve positions and pressure gradients",
    ["flow", "anatomy", "cycle"],
    "The atrioventricular valves separate atria from ventricles: tricuspid on the right, mitral on the left. The pulmonary and aortic valves guard the ventricular outflows. In a normally functioning valve, the direction of the pressure difference across it determines whether forward flow is possible. For example, the aortic valve opens for ejection after left ventricular pressure rises above aortic pressure. Knowing whether an item is describing a filling phase or an ejection phase helps identify the relevant valve pair.",
    "Trap: Valves are not opened by an ECG wave directly; use the pressure relationship.",
    [
      q(
        "Which valve lies between the right atrium and right ventricle?",
        3,
        ["Aortic", "Mitral", "Pulmonary", "Tricuspid"],
        [
          "Guards the left ventricular outflow.",
          "Is the left atrioventricular valve.",
          "Guards the right ventricular outflow.",
          "Is the right atrioventricular valve.",
        ],
      ),
      q(
        "In an intact valve system, which relationship initiates left ventricular ejection?",
        1,
        [
          "Aortic pressure rises above left ventricular pressure",
          "Left ventricular pressure rises above aortic pressure",
          "Left atrial pressure rises above left ventricular pressure",
          "Right ventricular pressure rises above pulmonary arterial pressure",
        ],
        [
          "This is the reverse gradient across the aortic valve.",
          "The forward gradient opens the aortic valve.",
          "This favours left ventricular filling rather than ejection.",
          "This pertains to right ventricular ejection.",
        ],
      ),
      q(
        "A diagram labels the valve immediately upstream of the left ventricle and downstream of its atrium. Which is it?",
        0,
        ["Mitral", "Aortic", "Tricuspid", "Pulmonary"],
        [
          "Guards the inlet to the left ventricle.",
          "Is in the outflow from the left ventricle.",
          "Is in the inlet to the right ventricle.",
          "Is in the outflow from the right ventricle.",
        ],
      ),
    ],
  ],
  [
    "CV03",
    "Cardiac cycle and the first two heart sounds",
    ["cycle"],
    "In early ventricular contraction, inlet valves have closed while outflow valves have not yet opened. Pressure can rise without a change in chamber volume: isovolumetric contraction. Ejection starts after the outflow valve opens. After ejection, the outflow valves close, and early ventricular relaxation proceeds with both valve sets closed until atrial pressure exceeds ventricular pressure. The first and second heart sounds are associated with closure of the atrioventricular and semilunar valve pairs, respectively.",
    "Trap: Isovolumetric does not mean pressure is constant; it means volume is unchanged.",
    [
      q(
        "Left ventricular pressure is rising, the mitral and aortic valves are both closed, and chamber volume is unchanged. Which phase fits?",
        2,
        [
          "Rapid filling",
          "Ventricular ejection",
          "Isovolumetric contraction",
          "Isovolumetric relaxation",
        ],
        [
          "Requires an open inlet valve.",
          "Requires an open outflow valve.",
          "Both valve sets are shut while contraction raises pressure.",
          "In this phase pressure falls, not rises.",
        ],
      ),
      q(
        "Which event is associated with the second heart sound?",
        0,
        [
          "Closure of the aortic and pulmonary valves",
          "Closure of the mitral and tricuspid valves",
          "Opening of both atrioventricular valves",
          "Onset of atrial systole",
        ],
        [
          "This valve closure pair marks S2.",
          "This valve closure pair is associated with S1.",
          "Opening for filling is not the defining event for S2.",
          "Atrial contraction is not the defining event for S2.",
        ],
      ),
      q(
        "The aortic valve has just closed, but the mitral valve has not yet opened. Left ventricular pressure falls. Which phase is this?",
        3,
        [
          "Isovolumetric contraction",
          "Rapid filling",
          "Ventricular ejection",
          "Isovolumetric relaxation",
        ],
        [
          "Pressure rises in contraction.",
          "Filling cannot occur through a closed inlet.",
          "Ejection cannot continue through a closed aortic valve.",
          "Pressure falls at fixed volume while both valves stay closed.",
        ],
      ),
    ],
  ],
  [
    "CV04",
    "Conduction pathway and the AV nodal pause",
    ["beats", "electrical"],
    "In normal sinus rhythm, the sinoatrial node initiates electrical activity. Activation spreads across the atria and reaches the atrioventricular node. Conduction slows there, giving ventricular filling additional time before ventricular activation. The impulse then travels through the atrioventricular bundle, its branches, and the Purkinje network. Learn the order as a route, not a list of interchangeable nodes. The atrial and ventricular mechanical events are responses to electrical activation; the electrical pathway is not itself a sequence of valve movements.",
    "Trap: Do not confuse the SA pacemaker with the AV delay.",
    [
      q(
        "Which structure normally initiates each beat in sinus rhythm?",
        0,
        [
          "Sinoatrial node",
          "Atrioventricular node",
          "Bundle of His",
          "Purkinje fibres",
        ],
        [
          "The normal dominant pacemaker is the SA node.",
          "The AV node receives activation downstream and slows it.",
          "This conducts downstream of the AV node.",
          "These are downstream ventricular conducting fibres.",
        ],
      ),
      q(
        "Where does normal conduction slow before the impulse enters the His–Purkinje system?",
        3,
        [
          "Left bundle branch",
          "Atrial muscle throughout both chambers",
          "Purkinje network",
          "Atrioventricular node",
        ],
        [
          "This is downstream of the bundle of His.",
          "The characteristic delay is not distributed equally across atrial muscle.",
          "This network distributes ventricular activation rapidly.",
          "The AV nodal delay follows atrial activation.",
        ],
      ),
      q(
        "Which sequence correctly orders three structures from earlier to later in a normally conducted beat?",
        1,
        [
          "AV node → SA node → Purkinje fibres",
          "SA node → AV node → bundle of His",
          "Purkinje fibres → AV node → SA node",
          "Bundle of His → SA node → AV node",
        ],
        [
          "The SA node normally precedes the AV node.",
          "This correctly places the initiating node before nodal delay and ventricular conduction.",
          "This reverses the main sequence.",
          "The bundle of His comes after both nodes.",
        ],
      ),
    ],
  ],
  [
    "CV05",
    "Normal ECG components",
    ["electrical"],
    "The surface electrocardiogram represents electrical activity, not the force of contraction. In the standard introductory mapping, the P wave corresponds to atrial depolarization; the QRS complex corresponds to ventricular depolarization; the T wave corresponds to ventricular repolarization. Atrial repolarization is generally obscured by the prominent QRS. The PR interval is measured from the start of the P wave to the start of the QRS, so it is not synonymous with the PR segment. These are waveform associations, not a method for diagnosing a patient from a text description.",
    "Trap: Electrical depolarization precedes the mechanical contraction it triggers.",
    [
      q(
        "Which electrical event is represented by the QRS complex in the standard teaching model?",
        2,
        [
          "Atrial depolarization",
          "Ventricular repolarization",
          "Ventricular depolarization",
          "Atrial repolarization alone",
        ],
        [
          "This is the P wave.",
          "This is represented by the T wave.",
          "The QRS represents ventricular depolarization.",
          "Atrial repolarization is usually masked, not the main source of QRS.",
        ],
      ),
      q(
        "When does measurement of the PR interval start?",
        0,
        [
          "At onset of the P wave",
          "At the end of the P wave",
          "At onset of the QRS complex",
          "At the end of the T wave",
        ],
        [
          "The interval includes the P wave.",
          "This is the start of the PR segment.",
          "This is the end, not start, of the PR interval.",
          "It is not a boundary of the PR interval.",
        ],
      ),
      q(
        "Which feature reflects recovery of ventricular electrical activation?",
        3,
        ["P wave", "PR interval", "QRS complex", "T wave"],
        [
          "Represents atrial depolarization.",
          "Spans onset of atrial to onset of ventricular depolarization.",
          "Represents ventricular depolarization.",
          "Represents ventricular repolarization.",
        ],
      ),
    ],
  ],
  [
    "CV06",
    "Stroke volume, cardiac output and ejection fraction",
    ["pump", "aha"],
    "Use units to choose the calculation. End-diastolic volume is the amount in the ventricle before ejection; end-systolic volume is what remains after ejection. Their difference is stroke volume, expressed per beat. Multiply stroke volume by heart rate to obtain cardiac output per minute. Ejection fraction uses the end-diastolic volume as its denominator: stroke volume divided by end-diastolic volume, usually reported as a percentage. The same stroke volume can correspond to different ejection fractions if initial filling volumes differ.",
    "Trap: A fraction ejected is not a volume ejected, and a volume per beat is not a flow per minute.",
    [
      q(
        "A teaching model has an end-diastolic volume of 140 mL and an end-systolic volume of 50 mL. What is the stroke volume?",
        0,
        ["90 mL", "50 mL", "140 mL", "190 mL"],
        [
          "Subtract 50 from 140.",
          "This is the volume remaining.",
          "This is the starting volume.",
          "The volumes are not added.",
        ],
      ),
      q(
        "In a model, stroke volume is 75 mL and rate is 80 beats/min. What is the cardiac output?",
        2,
        ["0.94 L/min", "5.0 L/min", "6.0 L/min", "8.0 L/min"],
        [
          "Dividing gives neither the correct value nor the intended unit.",
          "75 × 80 does not equal 5,000 mL/min.",
          "75 × 80 = 6,000 mL/min.",
          "80 is heart rate, not a flow multiplier expressed in litres.",
        ],
      ),
      q(
        "A simulated ventricle starts with 160 mL and retains 80 mL after ejection. What percentage of its starting volume was ejected?",
        1,
        ["25%", "50%", "80%", "100%"],
        [
          "The numerator is 80 mL, not 40 mL.",
          "80 mL out of 160 mL is 50%.",
          "80 is stroke volume in mL, not the percentage.",
          "Half the initial volume remains.",
        ],
      ),
    ],
  ],
  [
    "CV07",
    "Preload, afterload and contractility",
    ["pump", "starling"],
    "Separate the conditions of filling, ejection and muscle performance. Preload relates to myocardial stretch before contraction; end-diastolic volume is often a useful teaching proxy, not an exact synonym. Afterload describes the load the ventricle must overcome during ejection; arterial pressure can help illustrate it, although afterload is not identical to a single pressure value. Contractility represents intrinsic pumping strength at a given loading condition. The Frank–Starling mechanism describes how, over an appropriate physiological range, greater filling can increase the volume ejected per beat, even without changing intrinsic contractility.",
    "Trap: Varying preload while holding inotropy fixed is not evidence that inotropy changed.",
    [
      q(
        "In an isolated teaching model, end-diastolic filling increases within the physiological range while intrinsic contractility and afterload are held constant. What most directly describes an increase in stroke volume?",
        3,
        [
          "A fall in contractility",
          "A decrease in rate by definition",
          "A rise in defined afterload",
          "Frank–Starling response",
        ],
        [
          "Contractility was held constant.",
          "Heart rate is not determined by the stated result.",
          "Afterload is specified as constant.",
          "The response links greater filling and stretch to greater output per beat.",
        ],
      ),
      q(
        "A model ventricle must eject against a higher opposing arterial pressure, with other variables held equal. Which concept is being illustrated?",
        0,
        [
          "Increased afterload",
          "Increased intrinsic contractility",
          "Decreased preload",
          "Increased heart rate",
        ],
        [
          "The opposing ejection load has increased in this model.",
          "Intrinsic strength has not been changed.",
          "The question did not change filling.",
          "The question did not change pacing.",
        ],
      ),
      q(
        "Which measurement is often used as an introductory proxy for ventricular preload?",
        2,
        [
          "Heart rate",
          "Ejection fraction",
          "End-diastolic volume",
          "Systemic vascular resistance",
        ],
        [
          "Counts cycles, rather than filling extent.",
          "Is a ratio of ejected to initial volume.",
          "Estimates filling-related stretch under stated conditions.",
          "Describes vascular load, not end-diastolic filling.",
        ],
      ),
    ],
  ],
  [
    "CV08",
    "Pulse pressure and estimated MAP",
    ["pressure", "beats"],
    "Arterial pulse pressure is the difference between systolic and diastolic pressure. The mean arterial pressure is the time-averaged pressure over a cardiac cycle and is not generally the simple arithmetic midpoint of the high and low readings. A common teaching approximation at ordinary resting rates is diastolic pressure plus one-third of pulse pressure. The fraction reflects that the heart normally spends more of its cycle in diastole at rest. Use these relationships in the stipulated teaching model; do not use invented values to classify hypertension or make bedside decisions.",
    "Trap: The one-third relation is an approximation, not a universally exact measurement.",
    [
      q(
        "In a teaching example the systolic pressure is 126 mmHg and diastolic pressure is 78 mmHg. What is the pulse pressure?",
        1,
        ["42 mmHg", "48 mmHg", "78 mmHg", "102 mmHg"],
        [
          "126 minus 78 is not 42.",
          "Pulse pressure is 126 − 78.",
          "78 is the diastolic reading.",
          "102 is the midpoint of the two readings.",
        ],
      ),
      q(
        "Use the resting approximation. A model arterial pressure is 114/72 mmHg. What is estimated MAP?",
        2,
        ["72 mmHg", "79 mmHg", "86 mmHg", "93 mmHg"],
        [
          "This is the diastolic value alone.",
          "This does not add one-third of the 42 mmHg pulse pressure.",
          "72 + 42/3 = 86.",
          "This is the simple midpoint, not the requested estimate.",
        ],
      ),
      q(
        "In two model cycles, systolic and diastolic readings are identical. Why might exact mean arterial pressure still differ?",
        3,
        [
          "Pulse pressure must differ",
          "The diastolic reading is necessarily wrong",
          "Mean pressure is the difference between peaks",
          "The pressure waveform or time spent at each pressure differs",
        ],
        [
          "The stated high and low values yield the same pulse pressure.",
          "Identical extremes alone do not show a measurement error.",
          "That describes pulse pressure, not the time average.",
          "The average over a cycle depends on the intervening pressure and timing.",
        ],
      ),
    ],
  ],
  [
    "CV09",
    "Pressure gradient, radius and resistance",
    ["pressure", "vessels"],
    "Within a simple flow model, volume flow equals the pressure difference across the segment divided by its resistance. The pressure difference is not the same as absolute pressure at either end. In an ideal rigid cylindrical tube with steady laminar flow and fixed fluid viscosity and length, resistance varies inversely with the fourth power of radius. This model illustrates why changing vascular calibre can strongly influence flow. A living vascular bed has branching, compliance and regulation, so a numerical tube-model prediction is not automatically an in-vivo result.",
    "Trap: Doubling resistance halves flow only if the pressure gradient is held constant.",
    [
      q(
        "At a fixed pressure gradient, a model segment doubles its resistance. What happens to volume flow?",
        0,
        ["It halves", "It doubles", "It stays constant", "It quadruples"],
        [
          "Flow equals the fixed gradient divided by the increased resistance.",
          "Higher resistance at fixed pressure does not increase flow.",
          "A constant flow would require a compensating gradient change.",
          "No term in this fixed-gradient model yields a fourfold increase.",
        ],
      ),
      q(
        "In an ideal laminar tube model, the radius halves while length and viscosity stay fixed. By what factor does resistance increase?",
        3,
        ["2", "4", "8", "16"],
        [
          "The relationship is not linear in radius.",
          "This would invoke a square relationship.",
          "This would invoke a cube relationship.",
          "Inverse fourth-power scaling gives 2⁴ = 16.",
        ],
      ),
      q(
        "Two ideal segments have equal resistance. Which will carry more flow?",
        2,
        [
          "The segment with a higher downstream pressure regardless of upstream pressure",
          "The segment with a lower mean pressure at both ends regardless of the difference",
          "The segment with the greater upstream-to-downstream pressure difference",
          "They always carry equal flow",
        ],
        [
          "Absolute downstream pressure alone is insufficient.",
          "Absolute pressure levels do not determine the difference.",
          "At equal resistance, the greater driving difference gives greater flow.",
          "Equal resistances alone are not sufficient for equal flow.",
        ],
      ),
    ],
  ],
  [
    "CV10",
    "Short-term arterial baroreflex",
    ["reflex", "human"],
    "An acute change in arterial pressure changes stretch at the arterial baroreceptors. A rise in stretch normally increases afferent firing. At the level of the short-term reflex, this tends to increase cardiac parasympathetic activity and reduce sympathetic activity. A sudden pressure fall produces the opposite direction: reduced afferent firing, increased sympathetic activity and reduced cardiac vagal influence. Treat the reflex as negative feedback that counteracts a transient perturbation. It is not a complete explanation of long-term blood pressure regulation.",
    "Trap: Low pressure lowers sensor firing while increasing the compensatory sympathetic response.",
    [
      q(
        "An acute rise in arterial pressure stretches arterial baroreceptors. What is the initial change in afferent firing?",
        1,
        [
          "It decreases",
          "It increases",
          "It is replaced by ventricular conduction",
          "It is unchanged by stretch",
        ],
        [
          "Less stretch, not more, tends to reduce firing.",
          "Increased arterial wall stretch increases afferent firing.",
          "Cardiac conduction is a separate process.",
          "Stretch is the stimulus for these receptors.",
        ],
      ),
      q(
        "After a sudden pressure drop in a simplified intact baroreflex model, which combination is expected?",
        0,
        [
          "Less afferent firing and more sympathetic outflow",
          "More afferent firing and less sympathetic outflow",
          "Less afferent firing and less sympathetic outflow",
          "More afferent firing and more cardiac parasympathetic outflow",
        ],
        [
          "A fall in pressure reduces receptor input and increases compensatory sympathetic drive.",
          "This fits the direction of an acute pressure rise.",
          "The sympathetic change would tend to worsen the drop.",
          "This also matches the direction of the response to a pressure rise.",
        ],
      ),
      q(
        "Which statement best describes arterial baroreflex function in this lesson?",
        2,
        [
          "It sets long-term arterial pressure without other systems",
          "It converts ECG signals directly to valve motion",
          "It buffers rapid pressure changes by adjusting autonomic output",
          "It couples the two ventricles by moving blood directly between them",
        ],
        [
          "A short-term feedback loop is not the sole long-term determinant.",
          "This is not a relation between ECG waveforms and valves.",
          "Rapid autonomic compensation is the role illustrated here.",
          "The reflex does not create a ventricular blood pathway.",
        ],
      ),
    ],
  ],
];
export const checkedOn = "2026-12-06";
export const records = concepts.flatMap(
  ([id, title, refs, note, trap, questions]) => {
    const anchors = refs.map((k) => ({ ...evidence[k], checkedOn }));
    const meta = {
      unitId: id,
      status: "web_checked_draft",
      scope: "foundational cardiovascular physiology; not clinical guidance",
      anchors,
    };
    return [
      {
        kind: "note",
        tier: id === "CV01" || id === "CV02" ? "C" : "B",
        body: { ...meta, itemId: id + "-N", title, note, reviewTrap: trap },
      },
      ...questions.map((question, i) => ({
        kind: "question",
        tier: "B",
        body: {
          ...meta,
          itemId: id + "-Q" + (i + 1),
          slot: [
            "diagnostic-proposal",
            "practice-proposal",
            "transfer-proposal",
          ][i],
          title: title + " · question " + (i + 1),
          stem: question.stem,
          options: question.options,
          answer: String.fromCharCode(65 + question.answerIndex),
          answerIndex: question.answerIndex,
        },
      })),
    ];
  },
);
