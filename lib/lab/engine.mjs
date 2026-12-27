import { createHash } from "node:crypto";

export const catalog = [
  ["loops", "Signal loops", "Foundations", "A", "rise", "fall", "pause"],
  ["switches", "Switch states", "Foundations", "B", "blue", "amber", "green"],
  ["layers", "Layer order", "Patterns", "A", "top", "middle", "base"],
  ["mirrors", "Mirror patterns", "Patterns", "B", "east", "west", "north"],
  ["vectors", "Vector labels", "Systems", "C", "round", "square", "flat"],
  ["grids", "Grid groups", "Systems", "D", "edge", "center", "corner"],
  ["ratios", "Ratio groups", "Expansion", "A", "one", "two", "three"],
  ["paths", "Path classes", "Expansion", "C", "left", "right", "straight"],
].map(([id, label, group, key, ...choices]) => ({
  id,
  label,
  group,
  key,
  choices: [...choices, "none"],
  index: "ABCD".indexOf(key),
}));
const baselineCatalog = catalog.filter((c) => c.group !== "Expansion");
export const profiles = {
  "neet-fixture": {
    label: "NEET PG rehearsal",
    version: "fixture-neet-r1",
    labels: ["Foundations", "Patterns", "Systems", "Expansion"],
  },
  "ini-fixture": {
    label: "INI-CET rehearsal",
    version: "fixture-ini-r1",
    labels: ["Foundations", "Patterns", "Systems", "Expansion"],
  },
};
export const reasons = [
  "knowledge-gap",
  "confusion",
  "misread",
  "guess",
  "forgot",
];
export const sources = ["notes", "question-bank", "group-study", "other"];
const confidences = ["sure", "unsure", "guess"];
const validate = (x, m) => {
  if (!x) throw new RangeError(m);
};
const hash = (v) => createHash("sha256").update(v).digest("hex");
const known = (id) => catalog.find((c) => c.id === id);
const qPublic = (q) =>
  q
    ? {
        id: q.id,
        label: q.label,
        stem: q.stem,
        choices: q.choices,
        kind: q.kind,
      }
    : null;
function question(concept, kind, ordinal = 0) {
  const base = concept.index;
  const shift =
    kind === "baseline" ? 0 : kind === "holdout" ? 3 : 1 + (ordinal % 2);
  const code = (base - shift + (kind === "holdout" ? 5 : 6)) % 4;
  const order = Array.from(
    { length: 4 },
    (_, i) => concept.choices[(i + shift) % 4],
  );
  const index = order.indexOf(concept.choices[base]);
  const kindText =
    kind === "holdout"
      ? "Unseen trial"
      : kind === "baseline"
        ? "Diagnostic"
        : "Practice variation";
  return {
    id: concept.id + ":" + kind + ":" + ordinal,
    label: concept.label,
    kind,
    choices: order,
    index,
    stem:
      kind === "holdout"
        ? `Unseen trial: a four-stop ${concept.label.toLowerCase()} dial loops back at the end. Start at stop ${code + 1}; advance one stop, then reverse two. What label is at your final stop?`
        : `${kindText} ${ordinal + 1}: for the invented ${concept.label.toLowerCase()} token, take the ${["first", "second", "third", "fourth"][code]} label, then move back two places (wrap at the beginning). Which label does the rule select?`,
    explanation: `The fixture rule selects “${order[index]}”. This is a synthetic logic exercise, not exam or medical content.`,
  };
}
const add = (s, type, fields = {}) => {
  s.log.push({ day: s.day, type, ...fields });
};
export function createState(seed, profile, minutes) {
  validate(
    Object.hasOwn(profiles, profile),
    "Choose a supported fixture exam.",
  );
  validate([10, 20, 30].includes(minutes), "Choose 10, 20 or 30 minutes.");
  return {
    seed,
    profile,
    minutes,
    day: 0,
    stage: "baseline",
    baseline: {},
    assigned: {},
    misses: {},
    queue: {},
    answered: {},
    held: {},
    log: [{ day: 0, type: "synthetic-consent" }],
    report: [],
    expanded: false,
    revision: 1,
    last: null,
  };
}
function allocation(s) {
  const trouble = baselineCatalog.filter(
    (c) =>
      s.baseline[c.id]?.correct === false ||
      s.baseline[c.id]?.confidence === "guess",
  );
  const ordered = trouble.toSorted((a, b) =>
    hash(s.seed + a.id).localeCompare(hash(s.seed + b.id)),
  );
  const first = parseInt(hash(s.seed)[0], 16) % 2;
  ordered.forEach((c, n) => {
    const arm = (first + n) % 2 === 0 ? "system" : "control";
    s.assigned[c.id] = arm;
    s.misses[c.id] = {
      reason: s.baseline[c.id].correct ? "guess" : "knowledge-gap",
      source: "diagnostic",
    };
    if (arm === "system")
      s.queue[c.id] = {
        due: s.day,
        round: 0,
        outcome: "diagnostic miss or uncertain guess",
      };
  });
  s.stage = "daily";
}
function active(s) {
  if (s.stage === "baseline") {
    const c = baselineCatalog.find((c) => !(c.id in s.baseline));
    return c ? question(c, "baseline") : null;
  }
  if (s.stage === "assessment") {
    const c = catalog.find((c) => c.id in s.assigned && !(c.id in s.held));
    return c ? question(c, "holdout") : null;
  }
  return null;
}
function practice(s, id) {
  const c = known(id);
  if (
    !c ||
    s.stage !== "daily" ||
    !s.queue[id] ||
    s.queue[id].due > s.day ||
    s.assigned[id] === "control"
  )
    return null;
  return question(c, "practice", s.queue[id].round);
}
function answer(s, command) {
  const { id, choice, confidence } = command;
  validate(
    typeof id === "string" &&
      Number.isInteger(choice) &&
      choice >= 0 &&
      choice < 4,
    "Choose an answer.",
  );
  let q = active(s);
  if (s.stage === "daily") q = practice(s, id.split(":")[0]);
  validate(
    q?.id === id && !Object.hasOwn(s.answered, id),
    "That question is not available.",
  );
  if (q.kind !== "holdout")
    validate(
      confidences.includes(confidence),
      "Choose your confidence before grading.",
    );
  const concept = q.id.split(":")[0],
    correct = q.index === choice;
  s.answered[id] = true;
  if (q.kind === "baseline") {
    s.baseline[concept] = { correct, confidence };
    s.last = {
      kind: "baseline",
      text: "Diagnostic response recorded. Answers are not shown during baseline.",
    };
    if (Object.keys(s.baseline).length === baselineCatalog.length)
      allocation(s);
  } else if (q.kind === "holdout") {
    s.held[concept] = { correct, arm: s.assigned[concept] };
    s.last = {
      kind: "holdout",
      text: "Response saved; scoring stays hidden until all holdouts are complete.",
    };
    if (Object.keys(s.held).length === Object.keys(s.assigned).length) {
      s.stage = "results";
      s.last = null;
    }
  } else {
    const prior = s.queue[concept];
    const delay =
      !correct || confidence === "guess"
        ? 1
        : confidence === "unsure"
          ? 2
          : Math.min(14, 3 + prior.round * 2);
    s.queue[concept] = {
      due: s.day + delay,
      round: prior.round + 1,
      outcome: !correct
        ? "wrong answer"
        : confidence === "guess"
          ? "correct guess remains provisional"
          : "answered correctly",
    };
    if (!correct || confidence === "guess")
      s.misses[concept] = {
        reason: correct ? "guess" : "knowledge-gap",
        source: "practice",
      };
    s.last = {
      kind: "practice",
      correct,
      provisional: correct && confidence === "guess",
      text: q.explanation,
    };
  }
  add(s, "answer", { id, kind: q.kind });
}
export function apply(old, command) {
  const s = structuredClone(old);
  validate(command && typeof command === "object", "Action unavailable.");
  switch (command.action) {
    case "answer":
      answer(s, command);
      break;
    case "log-miss": {
      const c = known(command.id);
      validate(
        s.stage === "daily" &&
          c &&
          reasons.includes(command.reason) &&
          sources.includes(command.source),
        "Could not capture that miss.",
      );
      validate(
        c.group !== "Expansion" ||
          s.expanded ||
          Object.hasOwn(s.assigned, c.id),
        "Expand the fixture library first.",
      );
      s.misses[c.id] = { reason: command.reason, source: command.source };
      if (s.assigned[c.id] !== "control") {
        const prior = s.queue[c.id];
        s.queue[c.id] = {
          due: s.day,
          round: prior?.round ?? 0,
          outcome: "external miss: " + command.reason.replaceAll("-", " "),
        };
      }
      add(s, "external-miss", { concept: c.id });
      s.last = {
        kind: "external",
        text:
          s.assigned[c.id] === "control"
            ? "Logged without adding the held-back trial item to practice."
            : "Logged and added to today’s review.",
      };
      break;
    }
    case "advance":
      validate(
        s.stage === "daily" &&
          Number.isInteger(command.days) &&
          [1, 7, 30].includes(command.days),
        "Clock can move only during the fixture practice phase.",
      );
      s.day = Math.min(45, s.day + command.days);
      s.last = null;
      add(s, "simulated-clock");
      break;
    case "start-assessment":
      validate(
        s.stage === "daily" &&
          s.day >= 30 &&
          Object.keys(s.assigned).length > 0,
        "Day-30 trial is locked until day 30 and needs a diagnostic miss.",
      );
      s.stage = "assessment";
      s.last = null;
      add(s, "locked-holdouts-opened");
      break;
    case "expand":
      validate(
        s.stage === "daily" && !s.expanded,
        "Fixture expansion unavailable.",
      );
      s.expanded = true;
      add(s, "synthetic-library-expansion");
      break;
    case "report": {
      const allowed = ["ambiguous-wording", "broken-flow", "wrong-source"];
      validate(
        allowed.includes(command.reason) && s.report.length < 20,
        "Choose a report type.",
      );
      const id = "R" + (s.report.length + 1);
      s.report.push({ id, reason: command.reason, status: "open" });
      add(s, "report-open", { id });
      break;
    }
    case "close-report": {
      const row = s.report.find(
        (r) => r.id === command.id && r.status === "open",
      );
      validate(row, "No open report.");
      row.status = "reviewed";
      add(s, "report-reviewed", { id: row.id });
      s.revision++;
      break;
    }
    default:
      throw new RangeError("Action unavailable.");
  }
  return s;
}
export function panel(s, practiceId) {
  const profile = profiles[s.profile];
  const concepts = catalog
    .filter(
      (c) =>
        s.expanded ||
        c.group !== "Expansion" ||
        Object.hasOwn(s.assigned, c.id),
    )
    .map((c) => ({ id: c.id, label: c.label, group: c.group }));
  const due = Object.entries(s.queue)
    .filter(([id, v]) => v.due <= s.day && s.assigned[id] !== "control")
    .sort((a, b) => a[1].due - b[1].due || a[0].localeCompare(b[0]));
  const results =
    s.stage === "results"
      ? Object.fromEntries(
          ["system", "control"].map((arm) => {
            const list = Object.values(s.held).filter((r) => r.arm === arm);
            return [
              arm,
              {
                correct: list.filter((r) => r.correct).length,
                total: list.length,
              },
            ];
          }),
        )
      : null;
  return {
    profile,
    concepts,
    minutes: s.minutes,
    day: s.day,
    stage: s.stage,
    eligible: Object.keys(s.assigned).length,
    baselineDone: Object.keys(s.baseline).length,
    baselineTotal: baselineCatalog.length,
    holdoutDone: Object.keys(s.held).length,
    expanded: s.expanded,
    revision: s.revision,
    last: s.last,
    due: due.slice(0, Math.floor(s.minutes / 3)).map(([id, entry]) => ({
      id,
      label: known(id)?.label,
      reason: entry.outcome,
    })),
    overflowDue: Math.max(0, due.length - Math.floor(s.minutes / 3)),
    question: qPublic(
      s.stage === "daily" ? practice(s, practiceId) : active(s),
    ),
    results,
    reports: s.report,
  };
}
export function safeExport(s) {
  return {
    type: "synthetic-local-rehearsal",
    profile: profiles[s.profile]?.version,
    day: s.day,
    stage: s.stage,
    revision: s.revision,
    attempts: Object.keys(s.answered).length,
    reports: s.report,
    results: panel(s).results,
    clinicalApproved: false,
    liveDeployment: false,
  };
}
