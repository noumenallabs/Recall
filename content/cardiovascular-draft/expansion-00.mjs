// Supplement only. CV01–CV10's forty immutable intake records are unchanged.
import { concepts, evidence } from "./draft.mjs";

export const checkedOn = "2026-12-06";
const q = (refs, stem, key, rows) => ({ refs, stem, key, rows });
const draft = {
  CV01: [
    q(
      ["flow", "anatomy"],
      "In a closed, shunt-free heart–lung teaching circuit, both pumps run for several minutes. The right pump moves a greater volume per minute than the left pump. Before any corrective change, which compartment gains volume directly from this mismatch?",
      1,
      [
        [
          "The systemic circuit",
          "The left pump is supplying that circuit more slowly than blood is being removed by the right pump.",
        ],
        [
          "The pulmonary circuit",
          "Conservation of volume: more enters from the right pump than leaves through the left pump.",
        ],
        [
          "Both circuits equally",
          "A volume transfer between the circuits cannot increase both volumes in a closed model.",
        ],
        [
          "Neither circuit",
          "Unequal inflow and outflow cause accumulation until conditions change.",
        ],
      ],
    ),
    q(
      ["flow"],
      "In adult anatomy without a shunt, which pair of structure and flow direction shows that a vessel can be a vein even though it carries comparatively oxygen-rich blood?",
      2,
      [
        [
          "Aorta, left ventricle to systemic tissues",
          "The flow heads away from the heart through an artery.",
        ],
        [
          "Pulmonary artery, right ventricle to lungs",
          "The flow is away from the heart; the vessel is an artery.",
        ],
        [
          "Pulmonary vein, lungs to left atrium",
          "The blood has passed through the lungs and travels toward the heart.",
        ],
        [
          "Superior vena cava, upper body to right atrium",
          "It is a vein, but it returns blood after delivery of oxygen to systemic tissues.",
        ],
      ],
    ),
  ],
  CV02: [
    q(
      ["cycle"],
      "A ventricular filling simulator shows that left ventricular pressure has just fallen below left atrial pressure. Aortic pressure remains higher than ventricular pressure. In the ideal valve model, what happens next?",
      3,
      [
        [
          "Only the aortic valve opens",
          "The gradient across the aortic valve is still in the closing direction.",
        ],
        [
          "Both left-sided valves open",
          "Only the inlet has a forward pressure gradient.",
        ],
        [
          "Both left-sided valves stay shut throughout filling",
          "There can be no forward filling through the shut inlet.",
        ],
        [
          "The mitral valve opens while the aortic valve stays closed",
          "The inlet gradient now favours filling, while the outflow gradient still favours closure.",
        ],
      ],
    ),
    q(
      ["flow", "cycle"],
      "A teaching valve fails to seal at the left ventricular inlet. During ejection, left ventricular pressure is above both left atrial and aortic pressure. Where does flow through the failed seal travel?",
      0,
      [
        [
          "Left ventricle to left atrium",
          "The pressure gradient drives reverse flow through the leaky mitral inlet.",
        ],
        [
          "Left atrium to left ventricle",
          "This direction would oppose the stated pressure difference.",
        ],
        [
          "Aorta to left ventricle",
          "The pressure difference is forward across the aortic valve, and it is not the valve with the failed seal.",
        ],
        [
          "Left ventricle to right atrium",
          "No direct route between these chambers is included in the model.",
        ],
      ],
    ),
  ],
  CV03: [
    q(
      ["cycle"],
      "A synchronized recording marks S1. The next brief segment shows no inflow or outflow from the left ventricle. In a normal valve model, which volume is maintained until ejection begins?",
      1,
      [
        [
          "End-systolic volume",
          "This is reached after ejection, not immediately after filling.",
        ],
        [
          "End-diastolic volume",
          "The inlet has closed after filling; the ventricle has not ejected any of that starting volume.",
        ],
        [
          "Stroke volume",
          "Stroke volume denotes the amount expelled, not the amount currently in the chamber.",
        ],
        [
          "An intermediate volume between end-diastolic and end-systolic volumes",
          "An intermediate volume during systole would require some ejection to have occurred.",
        ],
      ],
    ),
    q(
      ["cycle"],
      "A simulator loses its sound labels but keeps synchronized pressures and left ventricular volume. At marker X, a steady decrease in volume stops just as the aortic pressure becomes greater than left ventricular pressure; both valves are then closed. Which sound belongs at X?",
      3,
      [
        [
          "S1, because the left atrioventricular valve has just closed",
          "S1 occurs near the start of systole, before this ejection.",
        ],
        [
          "S1, because the aortic valve has just opened",
          "Volume is ceasing to fall, not beginning to fall, and aortic valve opening does not define S1.",
        ],
        [
          "S2, because the mitral valve has just opened",
          "The mitral valve has not yet opened during isovolumetric relaxation.",
        ],
        [
          "S2, because the aortic component coincides with outflow valve closure",
          "The end of ejection and forward-gradient reversal locate the aortic component of S2.",
        ],
      ],
    ),
  ],
  CV04: [
    q(
      ["beats", "electrical"],
      "In a model beat, the SA node still initiates atrial activation. Downstream pathway times remain fixed, but the imposed delay between atrial activation and the His bundle is shortened. Which event moves earlier relative to atrial activation?",
      2,
      [
        [
          "Initiation by the SA node",
          "Its timing was held fixed in the model.",
        ],
        [
          "Atrial activation itself",
          "This is the reference event and is not moved by changing downstream conduction.",
        ],
        [
          "Onset of ventricular depolarization",
          "The impulse reaches the downstream ventricular pathway earlier.",
        ],
        [
          "The next SA impulse necessarily moves later",
          "The model gives no link between the imposed conduction delay and the next SA firing time.",
        ],
      ],
    ),
    q(
      ["electrical"],
      "A signal is recorded in the left bundle branch after reaching the common atrioventricular bundle. Which network is the next named part of the specialized pathway that distributes activation through the left ventricle?",
      0,
      [
        [
          "Purkinje fibres",
          "These are reached downstream from the ventricular bundle branch.",
        ],
        [
          "The right bundle branch",
          "The branches are parallel limbs of the ventricular pathway, not successive left-to-right steps.",
        ],
        [
          "The sinoatrial node",
          "This normally initiates the beat before atrial propagation.",
        ],
        [
          "The atrioventricular node",
          "The impulse has already passed this proximal relay.",
        ],
      ],
    ),
  ],
  CV05: [
    q(
      ["electrical"],
      "In a schematic ECG, P starts at 0 ms and ends at 90 ms, and the QRS starts at 160 ms. What are the PR interval and PR segment measurements, respectively?",
      1,
      [
        [
          "90 ms and 70 ms",
          "The first measurement uses P-wave duration, not the PR interval.",
        ],
        [
          "160 ms and 70 ms",
          "Measure the interval from P onset, and the segment from P end; both end at QRS onset.",
        ],
        ["70 ms and 160 ms", "These measurements are transposed."],
        [
          "160 ms and 90 ms",
          "90 ms measures P-wave duration, not the segment after it.",
        ],
      ],
    ),
    q(
      ["electrical", "cycle"],
      "In a simplified recording, an ECG channel detects QRS onset while an independent ventricular pressure sensor still shows its pre-contraction value. What is the best interpretation?",
      3,
      [
        [
          "The ventricles are already repolarizing",
          "Ventricular repolarization is represented mainly by the later T wave.",
        ],
        [
          "QRS onset is a direct measurement of ejection flow",
          "An ECG reports electrical activity; pressure and flow are measured separately.",
        ],
        [
          "The ECG establishes that the aortic valve has already opened",
          "Aortic opening requires a sufficient pressure gradient and need not coincide with QRS onset.",
        ],
        [
          "Ventricular electrical activation can be detected before the mechanical pressure rise",
          "The mechanical response follows depolarization.",
        ],
      ],
    ),
  ],
  CV06: [
    q(
      ["pump", "aha"],
      "Two model beats have the same ejection fraction of 60%. Beat A begins with 100 mL and beat B with 150 mL. How much more blood is ejected in beat B?",
      3,
      [
        [
          "0 mL",
          "Equal fractions of unequal starting volumes are unequal volumes.",
        ],
        [
          "20 mL",
          "This is the difference in the retained volumes (40 versus 60 mL), not the ejected volumes.",
        ],
        [
          "50 mL",
          "This is the difference in starting volume before applying the fraction.",
        ],
        ["30 mL", "The two ejected volumes are 60 and 90 mL."],
      ],
    ),
    q(
      ["pump"],
      "At one setting a pump runs at 60 beats/min with stroke volume 90 mL. At a second setting it runs at 90 beats/min with stroke volume 60 mL. What does the comparison show?",
      2,
      [
        [
          "Minute output rises by 50%",
          "This would require stroke volume to stay at 90 mL when rate rises.",
        ],
        [
          "Minute output falls by one third",
          "This compares stroke volume alone.",
        ],
        [
          "Minute output stays at 5.4 L/min",
          "With the stated reciprocal changes, the two products are each 5,400 mL/min.",
        ],
        ["Minute output doubles", "Neither product is twice the other."],
      ],
    ),
  ],
  CV07: [
    q(
      ["pump"],
      "In an isolated ventricle model, filling volume, pacing, and the ejection load are held fixed. Increasing intrinsic contractility reduces end-systolic volume. What happens to stroke volume?",
      0,
      [
        [
          "It increases",
          "At unchanged starting volume, a smaller retained volume means a larger ejected volume.",
        ],
        [
          "It decreases",
          "The ventricle retains less, not more, from the same starting volume.",
        ],
        [
          "It stays fixed because pacing is unchanged",
          "Pacing sets beats per minute, not the amount ejected per beat.",
        ],
        [
          "It cannot be compared without knowing heart rate",
          "End-diastolic and end-systolic volumes are sufficient for a stroke-volume comparison.",
        ],
      ],
    ),
    q(
      ["pump"],
      "In a ventricle model, filling increases and the arterial load opposing ejection also increases. The investigator does not specify the size of either change. What can be inferred about stroke volume from those directions alone?",
      2,
      [
        [
          "It must decrease because both effects oppose ejection",
          "An increase in filling can increase stroke volume over the relevant operating range.",
        ],
        [
          "It must increase because arterial load is another name for preload",
          "These are separate influences and the opposing load tends to reduce ejection.",
        ],
        [
          "Its net change cannot be determined",
          "The effects can oppose one another; their magnitudes and model response are needed.",
        ],
        [
          "It must be unchanged because both variables increased",
          "The changes need not be equal in effect.",
        ],
      ],
    ),
  ],
  CV08: [
    q(
      ["pressure"],
      "One schematic arterial cycle ranges from 70 to 110 mmHg. Every point of a second, equal-duration cycle is exactly 10 mmHg higher. How do pulse pressure and exact mean arterial pressure change?",
      1,
      [
        [
          "Pulse pressure and mean pressure both rise by 10 mmHg",
          "Raising the maximum and minimum by the same amount leaves their difference unchanged.",
        ],
        [
          "Pulse pressure is unchanged and mean pressure rises by 10 mmHg",
          "The range stays fixed, and a constant added to every pressure also adds to its time average.",
        ],
        [
          "Pulse pressure rises by 10 mmHg and mean pressure is unchanged",
          "The range does not increase and the entire cycle shifts upward.",
        ],
        [
          "Both are unchanged",
          "The pressure difference is unchanged, but the time average shifts upward.",
        ],
      ],
    ),
    q(
      ["pressure"],
      "An artificial pressure trace stays at 120 mmHg for one quarter of each cycle and 80 mmHg for the remaining three quarters. What is the exact mean pressure for this trace?",
      0,
      [
        ["90 mmHg", "Weight the two levels by duration: 120/4 plus 80 × 3/4."],
        [
          "About 93 mmHg",
          "The usual resting approximation is not needed when exact time weights are specified.",
        ],
        ["100 mmHg", "That arithmetic midpoint weights both levels equally."],
        [
          "40 mmHg",
          "This is the difference between the high and low levels rather than their time average.",
        ],
      ],
    ),
  ],
  CV09: [
    q(
      ["pressure"],
      "Two ideal rigid tubes carry the same Newtonian fluid at steady laminar flow and have the same length. Tube B has twice the radius of tube A but one quarter of its pressure drop. How does flow through B compare with A?",
      3,
      [
        [
          "One quarter as much",
          "This uses the pressure ratio but ignores the radius change.",
        ],
        [
          "Twice as much",
          "This would not account for the fourth-power dependence.",
        ],
        [
          "Sixteen times as much",
          "This is the radius effect alone, without the smaller driving pressure.",
        ],
        [
          "Four times as much",
          "The radius factor is 2⁴ = 16, and the lower pressure drop contributes a factor of 1/4.",
        ],
      ],
    ),
    q(
      ["pressure"],
      "An ideal rigid tube must maintain its original steady laminar flow. Viscosity has doubled while radius and length are unchanged. What pressure-drop adjustment is required in this model?",
      1,
      [
        [
          "Halve the pressure drop",
          "Lower pressure would further reduce the flow of the more viscous fluid.",
        ],
        [
          "Double the pressure drop",
          "Resistance is proportional to viscosity at fixed geometry; pressure drop must rise proportionally to maintain flow.",
        ],
        [
          "Keep the pressure drop unchanged",
          "That would halve flow under the stated assumptions.",
        ],
        [
          "Increase the pressure drop sixteenfold",
          "A sixteenfold factor can arise from halving radius, which did not change here.",
        ],
      ],
    ),
  ],
  CV10: [
    q(
      ["reflex", "pump"],
      "A short-term baroreflex teaching model responds to a sudden pressure drop. A separate experimental lock prevents cardiac effects but leaves the sympathetic pathway to systemic arterioles intact. What is the direction of the remaining arteriolar compensation?",
      2,
      [
        [
          "Dilation, lowering resistance",
          "That would tend to oppose pressure restoration rather than buffer the fall.",
        ],
        [
          "No change because the heart is locked",
          "The model still allows sympathetic control of arterioles.",
        ],
        [
          "Constriction, raising resistance",
          "Reduced arterial receptor firing during the fall normally increases sympathetic vasoconstrictor drive.",
        ],
        [
          "Constriction, lowering resistance",
          "Narrowing arterioles usually increases, rather than lowers, their resistance.",
        ],
      ],
    ),
    q(
      ["reflex", "pump"],
      "In a simulation, arterial pressure is held fixed and the only input changed is a brief increase in arterial-baroreceptor afferent firing. With the downstream reflex intact, which immediate directional tendency is expected?",
      0,
      [
        [
          "More cardiac vagal influence and less sympathetic outflow",
          "Increased firing is interpreted by the reflex as increased stretch; the autonomic response would tend to lower pressure if it were not held fixed.",
        ],
        [
          "Less cardiac vagal influence and more sympathetic outflow",
          "This is the typical response to reduced firing, not increased firing.",
        ],
        [
          "More sympathetic outflow with no cardiac vagal response by definition",
          "Afferent input is changed, not the definition of the downstream autonomic coupling.",
        ],
        [
          "No neural response because the pressure readout is fixed",
          "The relevant reflex input is the deliberately altered neural firing, not the displayed pressure.",
        ],
      ],
    ),
  ],
};

export const records = concepts.flatMap(([id, title]) =>
  draft[id].map(({ refs, stem, key, rows }, i) => ({
    kind: "question",
    tier: "B",
    body: {
      unitId: id,
      itemId: id + "-Q" + (i + 4),
      title: title + " · question " + (i + 4),
      status: "web_checked_draft",
      scope: "foundational cardiovascular physiology; not clinical guidance",
      slot: "practice-proposal",
      stem,
      answerIndex: key,
      answer: "ABCD"[key],
      options: rows.map(([text, rationale]) => ({ text, rationale })),
      anchors: refs.map((ref) => ({ ...evidence[ref], checkedOn })),
    },
  })),
);
