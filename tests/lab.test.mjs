import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createState,
  apply,
  panel,
  safeExport,
  catalog,
} from "../lib/lab/engine.mjs";
function startDaily(profile = "neet-fixture") {
  let s = createState("fixture-seed", profile, 10);
  for (const c of catalog.filter((c) => c.group !== "Expansion")) {
    const q = panel(s).question;
    assert.equal(q.id, c.id + ":baseline:0");
    assert.equal("index" in q, false);
    const chosen = (c.index + 1) % 4;
    s = apply(s, {
      action: "answer",
      id: q.id,
      choice: chosen,
      confidence: "sure",
    });
    assert.ok(!JSON.stringify(panel(s)).includes("holdout:"));
  }
  return s;
}
test("local consent envelope, profile and balanced split", () => {
  assert.throws(() => createState("x", "actual-exam", 20));
  const s = startDaily("ini-fixture");
  assert.equal(panel(s).profile.version, "fixture-ini-r1");
  assert.equal(
    Object.values(s.assigned).filter((x) => x === "system").length,
    3,
  );
  assert.equal(
    Object.values(s.assigned).filter((x) => x === "control").length,
    3,
  );
  assert.equal(panel(s).eligible, 6);
  assert.equal(panel(s).concepts.length, 6);
});
test("practice requires confidence, protects control and never consumes holdout", () => {
  let s = startDaily();
  const system = Object.keys(s.queue)[0],
    control = Object.keys(s.assigned).find((k) => s.assigned[k] === "control");
  assert.equal(panel(s, control).question, null);
  assert.throws(() =>
    apply(s, {
      action: "answer",
      id: system + ":holdout:0",
      choice: 0,
      confidence: "sure",
    }),
  );
  const q = panel(s, system).question;
  assert.throws(() =>
    apply(s, { action: "answer", id: q.id, choice: 0, confidence: "none" }),
  );
  const c = catalog.find((c) => c.id === system);
  s = apply(s, {
    action: "answer",
    id: q.id,
    choice: q.choices.indexOf(c.choices[c.index]),
    confidence: "guess",
  });
  assert.equal(s.last.provisional, true);
  assert.equal(panel(s, system).question, null);
  assert.throws(() =>
    apply(s, { action: "answer", id: q.id, choice: 0, confidence: "sure" }),
  );
  s = apply(s, { action: "advance", days: 1 });
  assert.notEqual(panel(s, system).question.id, q.id);
  s = apply(s, {
    action: "log-miss",
    id: control,
    reason: "confusion",
    source: "notes",
  });
  assert.equal(panel(s, control).question, null);
});
test("fixture trial opens on day 30, hides keys until finish, and exports anonymous results", () => {
  let s = startDaily();
  assert.throws(() => apply(s, { action: "start-assessment" }));
  s = apply(s, { action: "advance", days: 30 });
  s = apply(s, { action: "start-assessment" });
  for (let i = 0; i < 6; i++) {
    const v = panel(s);
    assert.equal(v.results, null);
    assert.equal(v.question.kind, "holdout");
    assert.equal("index" in v.question, false);
    s = apply(s, { action: "answer", id: v.question.id, choice: 0 });
  }
  const report = safeExport(s);
  assert.equal(report.stage, "results");
  assert.equal(report.results.system.total, 3);
  assert.equal(report.results.control.total, 3);
  assert.equal(report.clinicalApproved, false);
  assert.equal(report.liveDeployment, false);
  assert.equal("seed" in report, false);
});
test("gated expansion and maintenance version rehearsal", () => {
  let s = startDaily();
  assert.throws(() =>
    apply(s, {
      action: "log-miss",
      id: "ratios",
      reason: "guess",
      source: "notes",
    }),
  );
  s = apply(s, { action: "expand" });
  assert.equal(panel(s).concepts.length, 8);
  s = apply(s, {
    action: "log-miss",
    id: "ratios",
    reason: "guess",
    source: "notes",
  });
  assert.equal(panel(s, "ratios").question.kind, "practice");
  s = apply(s, { action: "report", reason: "ambiguous-wording" });
  assert.equal(panel(s).reports[0].status, "open");
  s = apply(s, { action: "close-report", id: "R1" });
  assert.equal(panel(s).reports[0].status, "reviewed");
  assert.equal(panel(s).revision, 2);
});
