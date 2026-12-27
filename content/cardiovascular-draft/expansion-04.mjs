// Original private authoring material. Not a medical review, learner build, or approved holdout.
export const checkedOn = "2026-12-06";
const mm = "https://www.merckmanuals.com/professional/";
const ref = (label, url, locator) => ({ label, url, locator });
export const evidence = {
  ausc: ref(
    "Merck Manual Professional · Cardiac auscultation",
    mm +
      "cardiovascular-disorders/approach-to-the-cardiac-patient/cardiac-auscultation",
    "Heart sounds; table of murmurs by timing; S2 splitting",
  ),
  valve: ref(
    "American Heart Association · Heart Valve Auscultation Guide",
    "https://professional.heart.org/-/media/PHD-Files/Education/Heart-Valve-Auscultation-Guide.pdf?sc_lang=en#page=1",
    "Page 1, timing and character of aortic and mitral murmurs; do not use intensity table",
  ),
  ecg: ref(
    "StatPearls · Electrocardiogram",
    "https://www.ncbi.nlm.nih.gov/books/NBK549803/",
    "Clinical Significance, rate calculation and sinus rhythm; paper speed and calibration",
  ),
  svt: ref(
    "2019 ESC guideline · Supraventricular tachycardia",
    "https://doi.org/10.1093/eurheartj/ehz467",
    "Sections 9.1 and 9.2; differential by QRS morphology and regularity; no treatment selection",
  ),
  av: ref(
    "Merck Manual Professional · Atrioventricular block",
    mm +
      "cardiovascular-disorders/specific-cardiac-arrhythmias/atrioventricular-block",
    "First-, second- and third-degree patterns and 2:1 classification caveat",
  ),
  rhythm: ref(
    "Merck Manual Professional · Overview of arrhythmias",
    mm +
      "cardiovascular-disorders/overview-of-arrhythmias-and-conduction-disorders/overview-of-arrhythmias",
    "Pathophysiology: impulse formation, impaired conduction, reentry, automaticity and escape",
  ),
  peri: ref(
    "2025 ESC guideline · Myocarditis and pericarditis",
    "https://doi.org/10.1093/eurheartj/ehaf192",
    "Cardiac tamponade section and Table 17: filling, accumulation rate, ventricular interaction and echo; no thresholds or intervention",
  ),
  echo: ref(
    "EACVI/ACVC/EACTAIC · Cardiac ultrasound in cardiovascular emergency and critical care",
    "https://doi.org/10.1093/ehjci/jeaf246",
    "Pericardial effusion/tamponade; ventricular collapse, respiratory interaction and limitation with high RV pressure",
  ),
  circ: ref(
    "OpenStax · Anatomy and Physiology §20.5",
    "https://openstax.org/books/anatomy-and-physiology-2e/pages/20-5-circulatory-pathways",
    "Pulmonary and systemic circuits and direction of flow",
  ),
  ph: ref(
    "2022 ESC/ERS guideline · Pulmonary hypertension",
    "https://academic.oup.com/eurheartj/article/43/38/3618/6673929",
    "Haemodynamic definitions, right ventricular function and pulmonary hypertension associated with left heart disease; no numeric criteria used",
  ),
  shunt: ref(
    "2025 AHA/ACC with partner societies · Adult congenital heart disease",
    "https://doi.org/10.1161/CIR.0000000000001402",
    "Isolated shunt lesions: ASD, VSD and PDA; shunt direction/volume loading context only",
  ),
  ats: ref(
    "American Thoracic Society · Statement on dyspnea",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC5448624/",
    "Definition, breathing discomfort mechanisms and clinical assessment limits",
  ),
  dyspnea: ref(
    "Merck Manual Professional · Dyspnea",
    mm + "pulmonary-disorders/symptoms-of-pulmonary-disorders/dyspnea",
    "Causes and suggestive findings table: heart failure, airway disorders and pulmonary embolism; not an algorithm",
  ),
  chest: ref(
    "AHA/ACC guideline · Chest pain evaluation",
    "https://professional.heart.org/en/science-news/2021-guideline-for-the-evaluation-and-diagnosis-of-chest-pain",
    "Top Things to Know; anginal equivalents and structured evaluation; no testing pathway used",
  ),
  chestDiff: ref(
    "Merck Manual Professional · Chest pain",
    mm +
      "cardiovascular-disorders/symptoms-of-cardiovascular-disorders/chest-pain",
    "Differential table for ischemic, pleuritic, pericardial and chest-wall causes; only clue interpretation",
  ),
};
const q = (stem, correct, ...distractors) => ({
  stem,
  choices: [correct, ...distractors],
});
export const concepts = [
  [
    "CV41",
    "Valve lesion timing and murmurs",
    ["ausc", "valve"],
    `Start by identifying the first and second heart sounds. The interval from the first to the second corresponds to ventricular systole; the next interval is diastole. An outflow obstruction produces turbulent forward flow when the affected ventricle ejects. Typical aortic stenosis therefore has an ejection murmur that rises and then falls. A valve can also leak when it ought to be closed. During systole the mitral valve ordinarily blocks return from the left ventricle to the left atrium. Mitral regurgitation can produce a murmur across systole. During diastole a leaky aortic valve permits backward flow into the ventricle, often producing an early diastolic murmur. Mitral stenosis, by contrast, impedes forward atrial to ventricular filling and classically produces a diastolic rumble. Timing, location, radiation and quality are separate clues. They are helpful when they agree, but the loudness of a murmur by itself is not a dependable measure of anatomic severity. This note describes teaching patterns, not an auscultation-only diagnostic rule.`,
    "Trap: Mitral does not mean diastolic; obstruction and regurgitation have different pressure gradients.",
    [
      q(
        "Which valve lesion directly creates turbulent forward flow from the left ventricle to the aorta during ventricular ejection?",
        [
          "Aortic stenosis",
          "The obstruction lies across the open outflow valve in systole.",
        ],
        [
          "Aortic regurgitation",
          "Its defining leak is retrograde into the ventricle in diastole.",
        ],
        [
          "Mitral stenosis",
          "It impedes filling of the left ventricle in diastole.",
        ],
        [
          "Mitral regurgitation",
          "The leak leads to the left atrium, not the aorta.",
        ],
      ),
      q(
        "The left ventricle sends some blood backward to the left atrium during contraction. Which stage contains the leak?",
        [
          "Ventricular systole",
          "The ventricular-to-atrial gradient while the mitral valve should be closed drives the leak.",
        ],
        [
          "Ventricular diastole alone",
          "Forward mitral filling normally takes place then.",
        ],
        [
          "Atrial systole only",
          "Atrial contraction is a late filling event, not the stated ventricular contraction.",
        ],
        [
          "Only after the next aortic opening",
          "That is not a prerequisite for a leaking mitral valve.",
        ],
      ),
      q(
        "A murmur starts just after S2 and fades in early diastole. Which mechanism best fits this classic teaching pattern?",
        [
          "Backflow across the aortic valve",
          "The pressure gradient from aorta to relaxing ventricle is initially large.",
        ],
        [
          "Left ventricular ejection through a narrowed aortic valve",
          "Ejection occurs before S2.",
        ],
        [
          "Mitral backflow spanning systole",
          "That occupies the interval before S2.",
        ],
        [
          "Atrial ejection into the pulmonary artery",
          "Normal atrial flow does not follow that route.",
        ],
      ),
      q(
        "Which sound description best fits classic mitral stenosis rather than mitral regurgitation?",
        [
          "Low-pitched diastolic filling rumble",
          "A narrowed mitral orifice impedes diastolic inflow.",
        ],
        [
          "Blowing apical systolic murmur",
          "That is a classic mitral regurgitation pattern.",
        ],
        [
          "Systolic ejection murmur at the base",
          "This suggests an outflow lesion rather than obstructed mitral filling.",
        ],
        [
          "Continuous noise across S2 without interruption",
          "That does not isolate diastolic flow across the mitral valve.",
        ],
      ),
      q(
        "Two simulated recordings localize to the apex. Recording A rises during filling; B persists throughout contraction. Which pattern is more consistent with a mitral leak?",
        [
          "Recording B, because the mitral valve should close during contraction",
          "A backward ventricular-to-atrial gradient can then produce regurgitant flow.",
        ],
        [
          "Recording A, because forward filling defines regurgitation",
          "Forward flow on filling is not leakage.",
        ],
        [
          "Both necessarily, because apical location specifies the mechanism",
          "Location alone does not resolve direction or timing.",
        ],
        [
          "Neither, because apical murmurs are all aortic",
          "The mitral valve can produce apical murmurs.",
        ],
      ),
    ],
  ],
  [
    "CV42",
    "Rate and rhythm reasoning without tracings",
    ["ecg"],
    `Describe a teaching rhythm by separating rate, regularity and the relation of atrial and ventricular activation. The intervals between consecutive ventricular activations estimate cycle length. For a regular rhythm with a known cycle length in seconds, divide the number of seconds in a minute by that length to estimate beats per minute. Paper spacing only acquires a time meaning once the recording speed is known. In an irregular rhythm, a single short or long interval may misrepresent average rate; count activations in a measured interval instead. A separate check asks whether identifiable atrial activity repeatedly precedes ventricular activity with a stable relationship. A regular ventricular rhythm alone does not establish sinus origin. Sinus origin is supported by the expected atrial activation pattern along with the appropriate sequence and relationship, interpreted with the full recording. An isolated rate is not a diagnosis. We practice the language and arithmetic here from fictional text descriptions with declared assumptions. Interpretation of actual recordings, image rights and clinical action are explicitly outside this draft.`,
    "Trap: Do not apply the regular-rate shortcut to a single interval in a markedly irregular rhythm.",
    [
      q(
        "In a regular fictional rhythm the ventricular cycle is 0.75 seconds. What is the ventricular rate?",
        ["80 beats/minute", "60 divided by 0.75 equals 80."],
        [
          "45 beats/minute",
          "That multiplies by the cycle length instead of dividing.",
        ],
        ["75 beats/minute", "This mistakes the decimal fraction for a rate."],
        ["120 beats/minute", "That would fit a 0.5-second cycle."],
      ),
      q(
        "In an irregular stream, twelve ventricular activations are counted during a ten-second window. What average rate does that window imply?",
        [
          "72 beats/minute",
          "Twelve times six estimates the count in a minute.",
        ],
        [
          "60 beats/minute",
          "This would correspond to ten activations in the same window.",
        ],
        [
          "120 beats/minute",
          "This scales a ten-second sample by ten rather than six.",
        ],
        [
          "12 beats/minute",
          "Twelve is a ten-second count, not a per-minute rate.",
        ],
      ),
      q(
        "Which extra finding supports sinus origin more directly than regular ventricular timing alone?",
        [
          "Atrial activation consistent with sinus origin, preceding each ventricular activation in a stable sequence",
          "Wave identity and activation sequence address origin, not just ventricular cadence.",
        ],
        [
          "Identical distances between successive ventricular activations",
          "Regularity alone also occurs in non-sinus rhythms.",
        ],
        [
          "A fixed paper speed",
          "Calibration helps measurement but does not define origin.",
        ],
        [
          "A clear label showing recording time",
          "The time label cannot establish the mechanism.",
        ],
      ),
      q(
        "Two displays show the same distance between consecutive ventricular marks. One moves twice as fast. How do their cycle durations compare?",
        [
          "The faster display represents half the cycle duration for that same distance",
          "Time equals distance divided by recording speed.",
        ],
        [
          "The faster display represents twice the cycle duration",
          "This reverses the conversion.",
        ],
        [
          "The durations must be identical",
          "Equal distance means equal time only at equal speeds.",
        ],
        [
          "The slower display represents half the duration",
          "A mark takes longer to cover the same distance at lower speed.",
        ],
      ),
      q(
        "A monitor report lists equal ventricular cycle lengths, yet atrial activations march independently. Which conclusion is justified?",
        [
          "The ventricular stream is regular; ventricular regularity does not establish sinus conduction",
          "The ventricular cadence and atrial-to-ventricular relationship are separate observations.",
        ],
        [
          "A regular ventricular stream proves normal atrioventricular conduction",
          "The independent atrial activity contradicts that inference.",
        ],
        [
          "Atrial and ventricular origin must be identical",
          "Two regular streams can have independent origins.",
        ],
        [
          "An average rate cannot be estimated from known equal intervals",
          "Known regular cycle length is enough for a rate estimate.",
        ],
      ),
    ],
  ],
  [
    "CV43",
    "Narrow and wide ventricular activation principles",
    ["svt", "ecg"],
    `The QRS is the surface expression of ventricular activation. An impulse arriving by the ordinary conduction system can recruit ventricular myocardium rapidly. An impulse that starts in ventricular muscle, or reaches the ventricles through an abnormal pathway, may recruit tissue less synchronously. A supraventricular impulse can also produce a wide complex when normal intraventricular conduction is delayed. Accordingly width informs a differential; it does not by itself establish where the rhythm started. A narrow complex generally favours ventricular activation through the rapid conduction system. It often accompanies a supraventricular mechanism, but it is not a statement of absolute origin. Separate the width question from regularity, rate and atrial-to-ventricular sequence. A narrow episode and a wide episode can each have more than one mechanism, even when both have identical ventricular rates. This exercise uses written descriptions only. It does not teach stopping rules, treatment, or simplified conclusions about a real person's electrocardiogram. It is designed to prevent the error of mistaking a visible morphology for a demonstrated mechanism.`,
    "Trap: A supraventricular rhythm can be wide with aberration; width is not a definitive origin test.",
    [
      q(
        "Which electrical event does the QRS principally represent?",
        [
          "Ventricular depolarization",
          "The complex records ventricular activation.",
        ],
        ["Atrial depolarization", "That is usually represented by the P wave."],
        [
          "Ventricular repolarization",
          "This is represented largely by the T wave.",
        ],
        [
          "Atrial mechanical contraction",
          "An electrical tracing does not directly measure mechanical shortening.",
        ],
      ),
      q(
        "Which mechanism can widen a QRS even if the initiating impulse is supraventricular?",
        [
          "Intraventricular conduction delay",
          "Delayed activation within the ventricles can broaden the complex.",
        ],
        [
          "An unchanged rapid His–Purkinje activation sequence",
          "That does not explain new broadening.",
        ],
        [
          "A recording label saying sinus",
          "Labelling alone cannot change cardiac conduction.",
        ],
        [
          "Lengthening the time between identical complexes",
          "Cycle length can change while the duration of each complex remains unchanged.",
        ],
      ),
      q(
        "Why can a ventricular muscle focus broaden activation?",
        [
          "The impulse can recruit muscle without immediate access to rapid coordinated conduction",
          "Initial slower spread can lengthen ventricular activation.",
        ],
        [
          "The ventricular muscle focus abbreviates all atrial activation",
          "Atrial activation is not the main origin of QRS width.",
        ],
        [
          "Ventricular activation no longer occurs",
          "The complex represents the ventricular activation that does occur.",
        ],
        [
          "The T wave itself becomes the QRS",
          "Repolarization and depolarization remain distinct.",
        ],
      ),
      q(
        "Two fictional episodes have equally broad complexes but one is regular and the other irregular. Which clue differs?",
        [
          "The spacing of ventricular activations",
          "Regularity concerns cycle-to-cycle intervals.",
        ],
        [
          "The width of the complexes",
          "The stem describes identical broad width.",
        ],
        [
          "The body location of all surface electrodes",
          "No position change is described.",
        ],
        [
          "The direction of atrial contraction with certainty",
          "Regularity does not directly establish that mechanical event.",
        ],
      ),
      q(
        "An electrical model runs at the same rate before and after one fast ventricular conduction branch is disabled. Complexes widen, and the atrial driver remains unchanged. What can be inferred?",
        [
          "The ventricular activation pattern changed without a change in driver",
          "This illustrates supraventricular activation with altered intraventricular conduction.",
        ],
        [
          "The driver necessarily shifted into ventricular myocardium",
          "The experiment held the atrial driver fixed.",
        ],
        [
          "Rate must have increased to explain width",
          "Rate was explicitly held constant.",
        ],
        [
          "Atrial activation itself must now be wider",
          "The described broadening concerns ventricular complexes.",
        ],
      ),
    ],
  ],
  [
    "CV44",
    "Atrioventricular conduction blocks",
    ["av", "ecg"],
    `Read a verbal description of atrioventricular block in terms of which atrial activations reach the ventricles. First-degree block is delayed conduction with each atrial activation still followed by a ventricular activation. In second-degree block, some atrial activations conduct and some do not. The classic Mobitz I sequence has increasing conduction delay before a missed ventricular response, then resets. In a classic Mobitz II sequence, a response is missed without the preceding progressive prolongation and the conducted beats show a stable interval, under appropriate rhythm and recording assumptions. When every other atrial activation is conducted, there may not be consecutive conducted beats from which to classify the second-degree pattern. Third-degree block means atrial impulses do not conduct to the ventricles; an escape rhythm can produce a separate ventricular cadence. An independent appearing atrial and ventricular rhythm is a clue but the broader recording context matters. These are mechanism-level descriptions of teaching patterns, not treatment decisions, prognosis rules or permission to classify a real tracing from a fragment.`,
    "Trap: A 2:1 pattern alone does not reliably distinguish Mobitz I from Mobitz II.",
    [
      q(
        "Every atrial impulse conducts in a teaching rhythm, but the atrial-to-ventricular interval is consistently abnormally prolonged. Which description fits?",
        [
          "First-degree AV block",
          "Conduction is delayed without dropped beats.",
        ],
        [
          "Second-degree AV block",
          "That would include an intermittent failure to conduct.",
        ],
        [
          "Complete AV block",
          "Complete block has no conducted atrial impulses.",
        ],
        [
          "No AV conduction delay",
          "The teaching description explicitly states abnormal prolongation.",
        ],
      ),
      q(
        "Delay lengthens progressively over several conducted beats, followed by one atrial beat without a ventricular response; the sequence then repeats. Which teaching pattern is described?",
        [
          "Mobitz I",
          "Progressively increasing delay followed by a dropped response is typical.",
        ],
        [
          "Mobitz II",
          "Progressive delay is not its defining teaching pattern.",
        ],
        ["First-degree block", "Some atrial activations fail to conduct here."],
        [
          "Third-degree block",
          "Several atrial activations demonstrably conduct.",
        ],
      ),
      q(
        "What makes a 2:1 conduction pattern hard to subtype from the interval pattern alone?",
        [
          "Consecutive conducted beats are absent, hiding any progressive delay",
          "Each conducted atrial beat alternates with a nonconducted one.",
        ],
        ["Every atrial beat conducts", "That would be a 1:1 sequence."],
        [
          "Every ventricular beat has the same origin in all possible mechanisms",
          "Subtyping cannot assume a universal site or origin.",
        ],
        [
          "The term 2:1 specifies a Mobitz type by definition",
          "It describes the conduction ratio rather than naming the subtype.",
        ],
      ),
      q(
        "A simplified model confirms no atrial impulse reaches the ventricles; a different slow ventricular driver continues. Which category fits?",
        [
          "Third-degree AV block with escape",
          "Atrial and ventricular activity persist without atrioventricular conduction.",
        ],
        [
          "First-degree AV block",
          "Each atrial impulse should conduct in first degree.",
        ],
        [
          "Mobitz I with grouped conducted beats",
          "There are no conducted beats to group.",
        ],
        [
          "Normal sinus conduction",
          "The independent ventricular driver is not conducting sinus activity.",
        ],
      ),
      q(
        "After a pacing change, a model goes from all atrial impulses conducting with a prolonged interval to intermittent nonconduction without prior progressive delay. Which change is the strongest evidence of a new category?",
        [
          "Some atrial impulses now fail to conduct",
          "Failed conduction, rather than delay alone, takes the pattern beyond first degree.",
        ],
        [
          "The atrial impulses are now delayed before reaching the atrium",
          "The observed interval concerns atrial-to-ventricular conduction.",
        ],
        [
          "Atrial activity can still be timed",
          "Its visibility does not distinguish the two patterns.",
        ],
        [
          "Complete loss of AV conduction has been proven",
          "Some beats still conduct, so complete block is not established.",
        ],
      ),
    ],
  ],
  [
    "CV45",
    "Mechanisms behind slow and fast rhythms",
    ["rhythm", "svt"],
    `An abnormal rate is an observation, not an explanation. Rhythm disturbances can begin with impulse formation, impulse propagation, or both. A slow ventricular rhythm can reflect a slow sinus driver, failure of some atrial impulses to reach the ventricles, or a slower escape driver after the usual source stops reaching them. Escape activity is a backup response; it does not by itself explain why the usual rhythm failed. A fast rhythm can reflect an appropriately accelerated sinus driver, abnormal automatic firing, or reentry, among other possibilities. In reentry, an activation can return to tissue that has recovered excitability and travel around the circuit again. By contrast, an automatic focus produces new impulses rather than requiring every activation to circulate. A repeated sequence can be regular under either mechanism. In a teaching model the most helpful evidence is what happens to the source and to conduction during a perturbation. Avoid treating gradual or abrupt onset as a rule that settles all mechanisms and avoid using rate alone to assign a real patient diagnosis.`,
    "Trap: A fast rate is not synonymous with reentry, and an escape rhythm can coexist with failed conduction.",
    [
      q(
        "What distinguishes a reentrant circuit from simple automatic firing in a model?",
        [
          "A returning impulse re-excites recovered tissue",
          "Recirculation sustains activation without each beat being a new spontaneous discharge.",
        ],
        [
          "Each beat must originate from an unrelated new spontaneous discharge",
          "That describes automatic generation rather than recirculation.",
        ],
        [
          "There can be no refractory period",
          "Recovery from refractoriness is important to permitting reentry.",
        ],
        [
          "The rate must always be slow",
          "Circulating activation can sustain a rapid rhythm.",
        ],
      ),
      q(
        "Atria continue at their ordinary pace but only some signals reach the ventricles. Which process directly explains a slower ventricular rate?",
        [
          "Impaired impulse conduction",
          "The atrial driver persists; transmission fails for some impulses.",
        ],
        [
          "Faster atrial automaticity",
          "The model states unchanged atrial rate.",
        ],
        [
          "Faster ventricular ejection",
          "Mechanical ejection speed does not transmit missing electrical impulses.",
        ],
        [
          "Uniform slowing of the atrial pacemaker",
          "Atrial pacing was unchanged.",
        ],
      ),
      q(
        "After silence from the usual driver, a lower-rate focus initiates activation. What is the best mechanism label?",
        [
          "Escape activity",
          "An alternate slower pacemaker emerges when dominant impulses no longer arrive.",
        ],
        [
          "An early premature beat",
          "A premature beat occurs earlier than expected, not after the stated pause.",
        ],
        ["Proof of reentry", "No circulating path has been demonstrated."],
        [
          "Mandatory normal sinus rhythm",
          "The driver is described as an alternate focus.",
        ],
      ),
      q(
        "A rapid focus fires repeatedly in disconnected tissue in a fictional simulation. A closed loop is not required. Which mechanism better matches?",
        [
          "Automatic firing",
          "The focus generates new impulses without a returning wave.",
        ],
        [
          "Obligatory macroscopic reentry",
          "The absence of a required circuit contradicts this explanation.",
        ],
        [
          "Complete loss of excitability",
          "Repeated impulses establish excitability.",
        ],
        [
          "Normal conduction delay without impulse generation",
          "The isolated focus is generating impulses.",
        ],
      ),
      q(
        "Two artificial signals accelerate equally. One stops when a loop is interrupted, and the other continues from its independent focus. What is strongest evidence for reentry?",
        [
          "Dependence on a continuously available circuit in the first signal",
          "Response to the specific perturbation distinguishes mechanisms despite equal rate.",
        ],
        [
          "Both signals reached the same rate",
          "Rate equality cannot demonstrate circuit dependence.",
        ],
        [
          "Continuing discharge from the independent focus",
          "Persistence without the loop supports a different mechanism.",
        ],
        [
          "The rate fell in one signal, proving all bradycardia is AV block",
          "Response in one model does not generalize to all slow rhythms.",
        ],
      ),
    ],
  ],
  [
    "CV46",
    "Tamponade physiology",
    ["peri", "echo"],
    `Pericardial effusion identifies fluid in the pericardial space; tamponade describes the resulting constraint when the pressure around the heart impairs filling enough to reduce output. The rate of accumulation and the ability of the sac to stretch matter. Equal fluid volumes do not necessarily produce equal pressures. When the heart is constrained, an increase in filling on one side can displace the shared septum and reduce the available filling space on the other. During spontaneous inspiration this can amplify the normal respiratory changes in ventricular filling and arterial pressure. A chamber with relatively low internal pressure may be compressed at a vulnerable point in the cycle when surrounding pressure exceeds it. Higher right-sided pressures can change the appearance of that sign. The amount of fluid, one physical finding and one image sign are each incomplete descriptions of the hemodynamic state. The point of the model is to distinguish a load around the pump from a primary failure of the muscle to contract. Real suspected tamponade requires clinical assessment; this note contains no intervention or threshold.`,
    "Trap: Visible fluid alone does not establish clinical tamponade; no emergency protocol is taught here.",
    [
      q(
        "What mechanical change defines the transition from an effusion alone to hemodynamically important tamponade?",
        [
          "External constraint substantially impairs filling and reduces output",
          "Tamponade is the hemodynamic consequence, not merely the presence of fluid.",
        ],
        [
          "Any tiny fluid layer is visible",
          "An effusion can exist without sufficient compression.",
        ],
        [
          "A new obstruction inside the aortic valve",
          "This does not describe pericardial constraint.",
        ],
        [
          "A primary increase in ventricular contractile force",
          "Greater contraction is not the mechanism defining tamponade.",
        ],
      ),
      q(
        "In two idealized cases the fluid volume is equal, but in one it arrives much more quickly. Why can the pressure effects differ?",
        [
          "The pericardium has less opportunity to accommodate rapid accumulation",
          "Pressure depends on both volume and accommodation.",
        ],
        [
          "Pericardial volume always predicts pressure exactly",
          "Equal volume does not require equal pressure in the stated model.",
        ],
        [
          "Rapid accumulation increases chamber contractility by definition",
          "The mechanism concerns filling, not a defining rise in intrinsic force.",
        ],
        [
          "Only slowly added fluid ever has a pressure effect",
          "Rapid accumulation can be important despite limited volume.",
        ],
      ),
      q(
        "When the fixed space around a constrained heart cannot expand, inspiration increases right-sided filling. What can happen to left-sided filling?",
        [
          "It falls as the shared septum shifts leftward",
          "The two ventricles compete for capacity in the restricted space.",
        ],
        [
          "It must increase by the same amount",
          "A fixed total capacity limits simultaneous expansion.",
        ],
        [
          "It remains fixed by definition in all phases",
          "Respiratory interaction can change it.",
        ],
        [
          "It ceases to depend on a pressure gradient",
          "Filling still depends on the pressure environment.",
        ],
      ),
      q(
        "Why might a compressed chamber fail to show the usual collapse sign in a model with unusually high right-sided intracavitary pressure?",
        [
          "The chamber pressure can resist external compression",
          "Whether collapse occurs depends on the relative pressures.",
        ],
        [
          "Higher internal pressure increases the net inward compressive gradient at equal external pressure",
          "It instead reduces that inward gradient.",
        ],
        [
          "Absence of collapse establishes that no pericardial fluid exists",
          "Fluid can remain present even without the sign.",
        ],
        [
          "Compressibility is unrelated to pressure",
          "The difference across the wall contributes to deformation.",
        ],
      ),
      q(
        "A pump model has normal intrinsic contraction but a tightly filled surrounding enclosure and low stroke volume. Which intervention-free measurement best tests the proposed mechanism?",
        [
          "Compare chamber filling and surrounding pressure across the cycle",
          "It directly examines limited filling due to external load.",
        ],
        [
          "Measure only a static estimate of enclosure fluid volume",
          "Volume alone is insufficient to show a hemodynamic effect.",
        ],
        [
          "Measure only the electrical pacing frequency",
          "The rate does not isolate a filling constraint.",
        ],
        [
          "Assume that low stroke volume proves weak muscle",
          "Reduced filling can lower stroke volume despite preserved contraction.",
        ],
      ),
    ],
  ],
  [
    "CV47",
    "Pulmonary versus systemic pressure loading",
    ["circ", "ph"],
    `The pulmonary circuit receives blood ejected by the right ventricle; the systemic circuit receives blood ejected by the left. Resisting pressure and pulsatile load are not the same in these two circuits. An isolated rise in pulmonary vascular resistance increases the load facing the right ventricle. An isolated rise in systemic arterial pressure increases the pressure the left ventricle must contend with during ejection. That is a statement about the immediate mechanically exposed ventricle, not a guarantee that the other side remains unaffected over time. Left heart disease can increase pulmonary venous and downstream pressure, so elevated pulmonary arterial pressure does not by itself prove a primary disorder of pulmonary arterioles. Similarly, an enlarged chamber does not establish the type of load; pressure overload and volume loading are distinct stresses and may coexist. Learn to draw the two circuits and place a hypothetical load at its actual location. For a real hemodynamic diagnosis, one pressure alone is insufficient. The questions here use a simple circuit and avoid thresholds and treatment selection.`,
    "Trap: Pulmonary arterial pressure can rise from upstream vascular resistance or downstream left-heart pressure.",
    [
      q(
        "In a two-circuit model, which pump directly faces a rise in pulmonary vascular resistance?",
        ["The right ventricle", "It ejects into the pulmonary circulation."],
        ["The left ventricle", "It ejects directly into the systemic circuit."],
        [
          "The left atrium",
          "It receives pulmonary venous return and does not directly eject into pulmonary arteries.",
        ],
        [
          "The right atrium",
          "It feeds the right ventricle rather than pumping into the lung arteries directly.",
        ],
      ),
      q(
        "A model raises aortic pressure while leaving pulmonary pressure initially unchanged. Which ventricle faces the direct rise in ejection pressure?",
        [
          "The left ventricle",
          "It ejects across the aortic valve into this higher pressure.",
        ],
        ["The right ventricle", "It ejects through the pulmonary valve."],
        [
          "Both equally by definition",
          "The circuits are connected in series but are exposed to different arterial loads.",
        ],
        [
          "Neither, because aortic pressure affects filling only",
          "Aortic pressure directly affects the left ventricle during ejection.",
        ],
      ),
      q(
        "What alternative mechanism blocks the inference that raised pulmonary arterial pressure always means primary pulmonary arteriolar disease?",
        [
          "Raised backward pressure from the left heart",
          "Elevated downstream pressure can raise pulmonary pressures without requiring a primary arteriolar cause.",
        ],
        [
          "The aorta always connects directly to the main pulmonary artery in an adult",
          "Those are separate arterial outflows in ordinary anatomy.",
        ],
        [
          "Pulmonary arterial pressure and vascular resistance are definitions of the same quantity",
          "Pressure reflects multiple quantities including flow and downstream pressure.",
        ],
        [
          "The right ventricle never generates pressure",
          "The RV generates the pressure driving pulmonary flow.",
        ],
      ),
      q(
        "Which is a volume-load change rather than direct evidence of a pressure-load change?",
        [
          "A model supplies more filling volume at unchanged ejection pressure",
          "The direct perturbation is volume; a pressure change has not been demonstrated.",
        ],
        [
          "Aortic pressure rises with unchanged filling",
          "This directly raises the left ventricular pressure demand.",
        ],
        [
          "Pulmonary vascular resistance rises with all other conditions held",
          "That directly increases right ventricular afterload.",
        ],
        [
          "An outflow obstruction demands a larger ejection gradient",
          "That is a pressure demand across the narrowed outflow.",
        ],
      ),
      q(
        "Two equally flowing pulmonary models have the same arterial pressure. Only model B has elevated downstream left atrial pressure. Why is a single arterial reading insufficient to infer resistance?",
        [
          "Resistance inference needs the pressure drop as well as flow",
          "Equal upstream pressure with differing downstream pressures gives different gradients.",
        ],
        [
          "Equal arterial pressure guarantees identical pressure drops",
          "A pressure drop also depends on the downstream measurement.",
        ],
        [
          "Downstream pressure is irrelevant whenever flow is known",
          "Both flow and gradient enter the simple resistance relationship.",
        ],
        [
          "Pulmonary arterial pressure is simply the aortic pressure renamed",
          "They refer to separate locations.",
        ],
      ),
    ],
  ],
  [
    "CV48",
    "Congenital shunt clues",
    ["shunt", "ausc"],
    `A congenital shunt lesion involves an abnormal postnatal communication that lets blood pass between circulatory regions. Identify the endpoints before deciding what flow would do. An atrial septal defect connects atria, a ventricular septal defect connects ventricles, and a patent ductus arteriosus preserves the fetal channel between aorta and pulmonary artery. When net flow is left to right, some oxygenated blood returns through the lungs, increasing pulmonary flow relative to systemic flow. This need not immediately make systemic arterial blood visibly desaturated. Direction and amount can change with the pressure and resistance in the two connected systems, and the anatomy alone does not fix the long-term course. Extra right-sided filling can contribute to the classic wide fixed split of the second sound in secundum atrial septal defect. A restrictive ventricular communication can have an audible high-gradient jet despite a relatively small flow burden. Persistent aortic-to-pulmonary flow across the cardiac cycle can produce the typical continuous ductal murmur. These are clues to test in a model, not proof in isolation or indications for closure.`,
    "Trap: A loud VSD murmur does not directly quantify shunt burden.",
    [
      q(
        "Which abnormal passage directly joins the ventricles?",
        [
          "Ventricular septal defect",
          "The defect lies between the two ventricular chambers.",
        ],
        ["Atrial septal defect", "This connects the atrial chambers."],
        [
          "Patent ductus arteriosus",
          "This channel connects two great arterial vessels.",
        ],
        [
          "An intact mitral valve",
          "This is a normal left-sided inlet, not a communication between ventricles.",
        ],
      ),
      q(
        "Which pair does a patent ductus arteriosus directly connect?",
        [
          "Aorta and pulmonary artery",
          "The fetal arterial connection persists after birth.",
        ],
        [
          "Right and left atria",
          "This is the location of an atrial communication.",
        ],
        [
          "Right and left ventricles",
          "This is the location of a ventricular communication.",
        ],
        [
          "Two pulmonary veins",
          "Normal ductal anatomy is not a venous connection.",
        ],
      ),
      q(
        "A stable simplified model has net flow from the systemic-side oxygenated stream back toward the lungs. Which relation follows?",
        [
          "Pulmonary flow exceeds systemic flow",
          "Blood recirculates through the lungs in addition to the flow that supplies the body.",
        ],
        [
          "Systemic flow necessarily exceeds pulmonary flow",
          "That reverses the net effect of recirculation in this model.",
        ],
        [
          "The two flows are exactly equal despite net shunting",
          "In this circulation the recirculated portion raises pulmonary flow.",
        ],
        [
          "The shunt must be right to left",
          "The stated direction sends blood back toward the lungs.",
        ],
      ),
      q(
        "Which sound clue is classically associated with secundum atrial septal defect?",
        [
          "Wide fixed splitting of S2",
          "The delayed pulmonary component shows little respiratory variation in the classic pattern.",
        ],
        [
          "A murmur confined to aortic diastolic backflow",
          "That describes a different mechanism.",
        ],
        [
          "A persistent ductal continuous murmur by definition",
          "An atrial connection is not the ductal arterial channel.",
        ],
        [
          "Always an audible high-gradient ventricular jet",
          "An ASD is not a communication between ventricles.",
        ],
      ),
      q(
        "Model A has a narrow ventricular defect and an audible jet. Model B has a large defect and a softer sound. Which additional evidence addresses the actual flow burden?",
        [
          "Measurements of pulmonary and systemic flow",
          "The flow relation estimates recirculation better than loudness alone.",
        ],
        [
          "The label “audible” on model A",
          "Audibility does not quantify the pulmonary recirculation.",
        ],
        [
          "The defect size alone, ignoring resistance",
          "Pressure and resistance also influence the amount shunted.",
        ],
        [
          "The heart rate alone",
          "Rate alone cannot resolve relative circuit flow.",
        ],
      ),
    ],
  ],
  [
    "CV49",
    "Integrated reasoning for breathlessness",
    ["ats", "dyspnea"],
    `Breathlessness is a reported experience, not a direct measurement of the cause. Mechanisms can include increased breathing work, mismatch between respiratory drive and ventilation, or a circulatory problem such as pulmonary congestion. Start by separating time course, exertional or positional pattern, accompanying features, and objective observations. Breathlessness worse when lying flat is termed orthopnea; it can support a congestion hypothesis when accompanied by compatible findings, but it is not a diagnosis on its own. Crackles and signs suggesting fluid overload can add support, while variable wheeze may suggest an airway mechanism. Neither sound settles the question by itself, and clues may coexist. Sudden symptoms have a different differential from slowly progressive exercise limitation; a chronology is information rather than a rule that eliminates alternatives. Normal oxygen saturation does not measure how uncomfortable breathing feels and does not identify the mechanism by itself. Learners should practice weighing concordant observations without excluding dangerous causes from one feature. The draft does not offer a triage pathway or advice for a particular person.`,
    "Trap: Labels and single findings are not diagnoses; no self-triage or clinical exclusion rule.",
    [
      q(
        "Which description is the definition of orthopnea in this exercise?",
        [
          "Breathlessness when lying down, improved by sitting or standing",
          "The observation has a positional relationship.",
        ],
        [
          "Any increase in respiratory rate",
          "Rate is a measurable sign, not specifically positional dyspnea.",
        ],
        [
          "Breathlessness only while climbing a hill",
          "Exertional symptoms are not necessarily related to lying flat.",
        ],
        [
          "A measured fall in hemoglobin",
          "That can be a causal clue, not the symptom definition.",
        ],
      ),
      q(
        "Which observation most directly records dyspnea itself?",
        [
          "The person reports uncomfortable breathing",
          "Dyspnea is the subjective breathing experience.",
        ],
        [
          "A monitor records oxygen saturation",
          "Saturation records oxygenation, not the experienced effort or discomfort.",
        ],
        [
          "A counter records respiratory rate",
          "Frequency does not directly measure breathing sensation.",
        ],
        [
          "A clinician sees no ankle swelling",
          "This is unrelated to direct measurement of the sensation.",
        ],
      ),
      q(
        "Which cluster better supports a congestion hypothesis than isolated variable wheeze?",
        [
          "Positional breathlessness with crackles and compatible signs of volume overload",
          "Concordant observations support a volume-related mechanism without proving it.",
        ],
        [
          "An isolated wheeze without the stated volume findings",
          "This can occur in airway disease and is not specific for congestion.",
        ],
        [
          "A stable posture with no breathing discomfort",
          "It supplies no direct support for the described syndrome.",
        ],
        [
          "A normal oxygen saturation alone",
          "It does not positively identify congestion.",
        ],
      ),
      q(
        "A fictional assessment notes that breathing became uncomfortable within minutes rather than over several months. What has been learned?",
        [
          "Time course that can shift the differential",
          "Timing is relevant but does not by itself identify or exclude the cause.",
        ],
        [
          "Cardiac and pulmonary causes have both been excluded",
          "Timing alone cannot exclude either domain.",
        ],
        [
          "The cause has been proven to be anxiety",
          "No evidence in the description establishes a single cause.",
        ],
        [
          "The person does not have dyspnea unless oxygen saturation falls",
          "Subjective breathing discomfort need not require low saturation.",
        ],
      ),
      q(
        "Two simulation participants have the same oxygen saturation, yet one experiences much harder breathing and a much higher breathing workload. Which conclusion follows?",
        [
          "Oxygen saturation alone cannot measure subjective breathlessness or breathing work",
          "Comparable oxygenation can coexist with different respiratory sensations and effort.",
        ],
        [
          "Their pulmonary mechanics must be identical",
          "Equal saturation does not fix the mechanics.",
        ],
        [
          "Their cardiac filling pressures must be identical",
          "Saturation is not a filling-pressure measurement.",
        ],
        [
          "One report must be false",
          "The same oxygenation does not invalidate either experience.",
        ],
      ),
    ],
  ],
  [
    "CV50",
    "Integrated reasoning for chest discomfort",
    ["chest", "chestDiff"],
    `Chest discomfort has several plausible mechanisms. Describing the sensation, its timing, activity relationship, associated features and context is more useful than treating one adjective as decisive. Pressure or tightness with exertion can support an ischemic hypothesis, but ischemic symptoms can also present as discomfort outside the chest or as shortness of breath or fatigue. A sharp pain related to breathing suggests a pleuritic pattern, which does not by itself identify a cause. Positional pain or localized tenderness may point toward other hypotheses without removing the need to consider important alternatives. Serious cardiac, vascular and pulmonary conditions can all produce chest symptoms, and real evaluations require a structured synthesis beyond the clues rehearsed here. Compare what a clue changes in the differential with what it actually proves. For example, two different disorders may both cause shortness of breath while differing in chronology or associated findings. This exercise is about reasoning from incomplete evidence, not rules for seeking, withholding, or delaying evaluation and not choices about tests or treatment.`,
    "Trap: Never use one descriptor, tenderness, or absence of central pain to exclude a dangerous cause.",
    [
      q(
        "A fictional history describes recurrent pressure with exertion. How should that observation influence the differential?",
        [
          "It supports considering myocardial ischemia without proving it",
          "The provoking pattern is compatible, but it is not diagnostic by itself.",
        ],
        [
          "It excludes all noncardiac causes",
          "A symptom pattern is rarely exclusive to one mechanism.",
        ],
        [
          "It is equivalent to a measured obstruction",
          "A history is not an anatomic measurement.",
        ],
        [
          "It essentially proves pleural inflammation",
          "Exertional pressure alone is not the characteristic evidence for that mechanism.",
        ],
      ),
      q(
        "Which observation can be an anginal equivalent even without a complaint of central chest pain?",
        [
          "Unexplained shortness of breath in a compatible context",
          "Ischemia can present with breathlessness rather than central pain.",
        ],
        [
          "A measured QRS width without any experience of symptoms",
          "An electrical measurement is not itself a symptom equivalent.",
        ],
        [
          "A normal rhythm strip by itself",
          "A recording is not an anginal symptom.",
        ],
        [
          "An unrelated bruise with no symptoms or context",
          "That does not on its own suggest equivalent ischemic symptoms.",
        ],
      ),
      q(
        "Sharp discomfort repeatedly worsens on deep inspiration. What can be stated from that clue alone?",
        [
          "The description is pleuritic; the mechanism remains unresolved",
          "It identifies a symptom pattern, not a specific disease.",
        ],
        [
          "Pulmonary embolism is conclusively excluded",
          "A pleuritic pattern cannot exclude a serious pulmonary cause.",
        ],
        [
          "Acute pericarditis is confirmed regardless of other findings",
          "Overlapping patterns require additional information.",
        ],
        [
          "The sensation is necessarily unrelated to the chest",
          "The respiration-associated character does not relocate it.",
        ],
      ),
      q(
        "Pressing one spot reproduces some of the discomfort. What is the appropriate inference in the teaching model?",
        [
          "A chest-wall source becomes more plausible, not the only possible explanation",
          "Local reproducibility is a clue with limited exclusion power.",
        ],
        [
          "Every vascular and cardiac alternative is ruled out",
          "One finding does not erase other potentially serious causes.",
        ],
        [
          "The examination proves myocardial ischemia",
          "A superficial mechanical trigger does not prove that mechanism.",
        ],
        [
          "The observation is incompatible with musculoskeletal pain",
          "Localized tenderness can fit a chest-wall process.",
        ],
      ),
      q(
        "A learning case has two patterns: reproducible soreness on touching one rib and a separate recurrent pressure during exertion. Why analyze the patterns separately?",
        [
          "One plausible mechanism does not have to account for both patterns",
          "The patterns may differ in cause and need independent assessment.",
        ],
        [
          "Tenderness always makes all other symptoms benign",
          "A reassuring explanation for one symptom does not settle the second.",
        ],
        [
          "Pressure on exertion proves neither symptom is real",
          "Differences in provoking circumstances do not invalidate either symptom.",
        ],
        [
          "The two patterns are equivalent because both involve the chest",
          "Location alone does not make their mechanisms identical.",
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
const tierA = new Set(["CV46", "CV49", "CV50"]);
export const records = concepts.flatMap(
  ([id, title, refs, note, reviewTrap, questions], i) => {
    const anchors = refs.map((k) => ({ ...evidence[k], checkedOn }));
    const meta = {
      unitId: id,
      status: "web_checked_draft",
      scope:
        "Original text-only learning draft; no clinical decision rules, medical approval, or licence to release.",
      anchors,
      ...(i >= 1 && i <= 3
        ? {
            scopeCaveat:
              "Text-only principles; defer real ECG recordings and image interpretation to M4. Lead must confirm text-only scope.",
          }
        : {}),
      ...(tierA.has(id)
        ? {
            scopeCaveat:
              "Clinical reasoning only; Tier A proposed conservatively; no thresholds, triage, or management.",
          }
        : {}),
    };
    const tier = tierA.has(id) ? "A" : "B";
    return [
      {
        kind: "note",
        tier,
        body: { ...meta, itemId: id + "-N", title, note, reviewTrap },
      },
      ...questions.map(({ stem, choices }, n) => {
        const answerIndex = (i * 3 + n) % 4;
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
            itemId: id + "-Q" + (n + 1),
            slot: slots[n],
            title: title + " · question " + (n + 1),
            stem,
            options,
            answer: "ABCD"[answerIndex],
            answerIndex,
            ...(n === 4
              ? {
                  releaseCaveat:
                    "Transfer draft only. Do not promote as practice or as an approved holdout without independent review and sponsor authorization.",
                }
              : {}),
          },
        };
      }),
    ];
  },
);
