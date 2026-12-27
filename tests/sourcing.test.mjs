import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFile, loadContext } from "../scripts/check-sourcing.mjs";

// The ChatGPT sourcing checker: shape, rules, duplicates and banned sources.
const fact = (n, host = "www.who.int") => ({
  claim: `Testable fact number ${n} about this concept.`,
  source_url: `https://${host}/page-${n}`,
  source_title: `Source ${n}`,
});
const research = (concept, extra = {}) => ({
  file: "RAD-R001",
  subject: "Radiology",
  topic: "Radiation physics and protection",
  concept,
  why_tested: "Asked often.",
  facts: [1, 2, 3, 4, 5].map((n) => fact(n)),
  clinical_angle: "A radiographer asks about dose.",
  numbers: ["20 mSv"],
  traps: ["Mix-up."],
  ...extra,
});

test("sourcing files are checked against the work list and the rules", async (t) => {
  const ctx = await loadContext();
  const dir = await mkdtemp(join(tmpdir(), "sourcing-"));
  const write = async (name, lines) => {
    const p = join(dir, name);
    await writeFile(
      p,
      lines
        .map((l) => (typeof l === "string" ? l : JSON.stringify(l)))
        .join("\n"),
    );
    return p;
  };
  const existing = (await ctx.existingFor("Radiology"))[0];

  await t.test(
    "a clean research file passes, code fences tolerated",
    async () => {
      const r = await checkFile(
        await write("RAD-R001.jsonl", [
          "```json",
          research("Inverse square law"),
          research("Half-value layer"),
          "```",
        ]),
        ctx,
      );
      assert.deepEqual(r.errors, []);
      assert.equal(r.items, 2);
      assert.ok(r.warnings.some((w) => w.includes("2 of 15")));
    },
  );

  await t.test(
    "bad JSON, missing fields, few facts, duplicates, existing concepts and banned sources fail",
    async () => {
      const r = await checkFile(
        await write("RAD-R001.jsonl", [
          "not json",
          research("Half-value layer", { facts: [fact(1)] }),
          research("half value layer"),
          research(existing),
          research("Rad dose", {
            facts: [1, 2, 3, 4, 5].map((n) =>
              fact(n, n === 1 ? "www.prepladder.com" : "www.who.int"),
            ),
          }),
          { ...research("No angle"), clinical_angle: "" },
        ]),
        ctx,
      );
      const all = r.errors.join("\n");
      assert.match(all, /line 1: not valid JSON/);
      assert.match(all, /1 facts, expected 5-8/);
      assert.match(all, /duplicate concept/);
      assert.match(all, /already in the bank/);
      assert.match(all, /not allowed \(www\.prepladder\.com\)/);
      assert.match(all, /missing "clinical_angle"/);
    },
  );

  await t.test(
    "deepen files must stay on their concepts; image licences are restricted",
    async () => {
      const row = ctx.worklist.find((w) => w.file.startsWith("RAD-D"));
      const asked = row.concepts.split(" | ")[0];
      const deepen = (c) => ({
        file: row.file,
        subject: "Radiology",
        concept: c,
        facts: [1, 2, 3, 4, 5, 6].map((n) => fact(n)),
        scenarios: ["A", "B"],
        comparisons: ["C"],
        numbers: [],
        traps: ["T"],
      });
      const d = await checkFile(
        await write(`${row.file}.jsonl`, [
          deepen(asked),
          deepen("Something else"),
        ]),
        ctx,
      );
      assert.equal(d.errors.length, 1);
      assert.match(d.errors[0], /not one of this file's concepts/);

      const imgRow = ctx.worklist.find((w) => w.file.startsWith("RAD-I"));
      const image = (license, page) => ({
        file: imgRow.file,
        subject: "Radiology",
        topic: imgRow.topic,
        concept: "Pneumothorax",
        source_page: page,
        image_url: page,
        license,
        author: "A. Author",
        what_it_shows: "Chest X-ray.",
        key_findings: ["Visceral pleural line"],
        diagnosis: "Pneumothorax",
      });
      const i = await checkFile(
        await write(`${imgRow.file}.jsonl`, [
          image(
            "CC BY-SA 4.0",
            "https://commons.wikimedia.org/wiki/File:A.png",
          ),
          image(
            "CC BY-NC-SA 3.0",
            "https://commons.wikimedia.org/wiki/File:B.png",
          ),
          image("CC BY 4.0", "https://radiopaedia.org/cases/1"),
        ]),
        ctx,
      );
      const all = i.errors.join("\n");
      assert.match(all, /line 2: licence "CC BY-NC-SA 3.0" is not allowed/);
      assert.match(
        all,
        /line 3: source_page is from a source that is not allowed/,
      );
      assert.doesNotMatch(all, /line 1:/);
    },
  );

  await t.test("an unknown file id is refused", async () => {
    const r = await checkFile(
      await write("XYZ-R999.jsonl", [{ ...research("A"), file: "XYZ-R999" }]),
      ctx,
    );
    assert.match(r.errors[0], /unknown work-list file/);
  });
  await t.test(
    "a long-run batch file is checked job by job, with no repeats across jobs",
    async () => {
      const r2 = (concept, extra = {}) =>
        research(concept, {
          file: "RAD-R002",
          topic: "Imaging modalities: X-ray, CT, MRI, ultrasound",
          ...extra,
        });
      const ok = await checkFile(
        await write("B001-RAD-R.jsonl", [
          r2("Ultrasound physics", {
            quote: undefined,
            confused_with: [
              { concept: "Doppler", difference: "measures flow" },
            ],
          }),
          research("Inverse square law", {
            file: "RAD-R003",
            topic: "Contrast agents and reactions",
          }),
        ]),
        ctx,
      );
      assert.deepEqual(ok.errors, []);
      assert.deepEqual(ok.jobs, ["RAD-R002", "RAD-R003"]);
      const bad = await checkFile(
        await write("B001-RAD-R.jsonl", [
          r2("Ultrasound physics"),
          research("ultrasound physics", {
            file: "RAD-R003",
            topic: "Contrast agents and reactions",
          }),
          r2("X-ray production in the diagnostic tube"),
          r2("Odd link", {
            facts: [1, 2, 3, 4, 5].map((n) => ({
              ...fact(n),
              source_url: `https://www.who.int/page-${n}.`,
            })),
          }),
        ]),
        ctx,
      );
      const all = bad.errors.join("\n");
      assert.match(all, /RAD-R003 line 2: duplicate concept/);
      assert.match(all, /RAD-R002 line 3: .*earlier file/);
      assert.ok(bad.warnings.some((w) => /probably a typo/.test(w)));
    },
  );
});
