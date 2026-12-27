import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_BOOKMARK_TAG_LENGTH,
  MAX_CUSTOM_BOOKMARK_TAGS,
  PRESET_BOOKMARK_TAGS,
  UNTAGGED_TAG_KEY,
  formatSavedPracticeLabel,
  parseSavedTagsParam,
  sanitizeSavedTagFilter,
  validateBookmarkTagLabel,
} from "../lib/bookmark-tags.ts";

const WRONG_STATE = { code: "55000" };
const INVALID = { code: "22023" };

const CONCEPTS = [
  {
    conceptId: "MED-tag-1",
    subject: "Medicine",
    title: "Tag Concept Medicine",
    aliases: [],
  },
  {
    conceptId: "PHR-tag-2",
    subject: "Pharmacology",
    title: "Tag Concept Pharma",
    aliases: [],
  },
  {
    conceptId: "PAT-tag-3",
    subject: "Pathology",
    title: "Tag Concept Pathology",
    aliases: [],
  },
];

const mkQ = (itemId, conceptId) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. Which option is right?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 1,
    anchors: [],
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: "note",
    tier: "C",
    body: {
      itemId: `N-${c.conceptId}`,
      conceptId: c.conceptId,
      title: c.title,
      core: "Core.",
      trap: "Trap.",
      anchors: [],
    },
  })),
  mkQ("MED-tag-1-q1", "MED-tag-1"),
  mkQ("PHR-tag-2-q1", "PHR-tag-2"),
  mkQ("PAT-tag-3-q1", "PAT-tag-3"),
];

test("bookmark-tags helper validation, URL parsing, and practice CTA formatting", () => {
  assert.equal(PRESET_BOOKMARK_TAGS.length, 4);
  assert.deepEqual(
    PRESET_BOOKMARK_TAGS.map((t) => t.key),
    [
      "preset:high_yield",
      "preset:revisit_before_exam",
      "preset:confusing",
      "preset:image_or_table",
    ],
  );

  assert.deepEqual(validateBookmarkTagLabel("  Pharma   drugs  "), {
    ok: true,
    label: "Pharma drugs",
  });
  assert.equal(validateBookmarkTagLabel("   ").ok, false);
  assert.equal(
    validateBookmarkTagLabel("a".repeat(MAX_BOOKMARK_TAG_LENGTH + 1)).ok,
    false,
  );
  assert.equal(validateBookmarkTagLabel("High-yield").ok, false);
  assert.equal(validateBookmarkTagLabel("untagged").ok, false);
  assert.equal(validateBookmarkTagLabel("All saved").ok, false);

  const customUuid = "00000000-0000-4000-8000-000000000101";
  assert.deepEqual(
    sanitizeSavedTagFilter([
      "preset:high_yield",
      customUuid.toUpperCase(),
      "untagged",
      "bad-key",
      "preset:high_yield",
    ]),
    ["preset:high_yield", customUuid, "untagged"],
  );
  assert.equal(sanitizeSavedTagFilter([]), null);
  assert.deepEqual(parseSavedTagsParam(`preset:confusing,${customUuid}`), [
    "preset:confusing",
    customUuid,
  ]);
  assert.equal(parseSavedTagsParam("invalid-only"), null);

  const sampleTags = [
    ...PRESET_BOOKMARK_TAGS.map((p) => ({ key: p.key, label: p.label })),
    { key: customUuid, label: "Pharma drugs" },
  ];
  assert.equal(
    formatSavedPracticeLabel({
      selectedTags: [],
      tags: sampleTags,
      subject: "",
      count: 5,
    }),
    "Practise saved (5)",
  );
  assert.equal(
    formatSavedPracticeLabel({
      selectedTags: ["preset:high_yield"],
      tags: sampleTags,
      subject: "",
      count: 3,
    }),
    "Practise High-yield (3)",
  );
  assert.equal(
    formatSavedPracticeLabel({
      selectedTags: [customUuid],
      tags: sampleTags,
      subject: "Medicine",
      count: 2,
    }),
    "Practise Pharma drugs in Medicine (2)",
  );
  assert.equal(
    formatSavedPracticeLabel({
      selectedTags: [UNTAGGED_TAG_KEY],
      tags: sampleTags,
      subject: "",
      count: 1,
    }),
    "Practise untagged (1)",
  );
  assert.equal(
    formatSavedPracticeLabel({
      selectedTags: ["preset:high_yield", customUuid],
      tags: sampleTags,
      subject: "",
      count: 4,
    }),
    "Practise tagged (4)",
  );
});

test("bookmark tags SQL RPCs, limits, cascades, filtering, custom runs, mocks, guest merge, and export/delete", async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile("postgres/bootstrap-roles.sql", "utf8"));
  for (const file of (await readdir("postgres/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, "utf8"));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: who }),
      ]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = [], role = "recall_web") =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query(
      "insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())",
      [id, role],
    );
    return id;
  };

  const agent = await newId("agent_service");
  const rev1 = await newId("reviewer");
  const rev2 = await newId("reviewer");
  const lead = await newId("lead_reviewer");
  const studentA = await newId("student");
  await db.query(
    `insert into recall_auth."user"(id, name, email, "isAnonymous") values ($1, 'Student A', $2, false)`,
    [studentA, "student-a@example.com"],
  );
  const studentB = await newId("student");
  const guest = crypto.randomUUID();
  await db.query(
    `insert into recall_auth."user"(id, name, email, "isAnonymous") values ($1, 'Anonymous', $2, true)`,
    [guest, `temp-${guest}@guest.recall.invalid`],
  );
  await call(guest, "traps.join_as_guest()");

  // Seed and release 3 questions across Medicine, Pharmacology, Pathology
  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["tag-fixture", JSON.stringify(ENTRIES)],
  );
  const entries = (
    await db.query("select item_id, version_id from gate.draft_packet_entries")
  ).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(
        r,
        "recall_web",
        "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
        [v, "approve", "Reviewed"],
      );
    }
    await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
      v,
      "Rights verified",
    ]);
  }
  await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
    versions,
  ]);

  const { rows: published } = await db.query(
    `select item_id as id, version_id, body->>'conceptId' as concept_id from traps.published where kind = 'question' order by body->>'conceptId'`,
  );
  const byConcept = Object.fromEntries(published.map((r) => [r.concept_id, r]));
  const qMed = byConcept["MED-tag-1"];
  const qPhr = byConcept["PHR-tag-2"];
  const qPat = byConcept["PAT-tag-3"];

  const SEED = "a".repeat(32);

  await t.test(
    "pre-existing bookmarks remain untagged and 4 built-in presets work without setup",
    async () => {
      // Save all 3 questions (simulating pre-existing bookmarks)
      assert.deepEqual(
        await call(studentA, "traps.toggle_saved_item($1::uuid)", [qMed.id]),
        { saved: true },
      );
      assert.deepEqual(
        await call(studentA, "traps.toggle_saved_item($1::uuid)", [qPhr.id]),
        { saved: true },
      );
      assert.deepEqual(
        await call(studentA, "traps.toggle_saved_item($1::uuid)", [qPat.id]),
        { saved: true },
      );

      const initial = await call(
        studentA,
        "traps.list_bookmark_tags(null, $1)",
        ["any"],
      );
      assert.equal(initial.totalSaved, 3);
      assert.equal(initial.untaggedCount, 3);
      assert.equal(initial.customCount, 0);
      assert.equal(initial.maxCustomTags, MAX_CUSTOM_BOOKMARK_TAGS);
      assert.equal(initial.tags.length, 4);
      assert.ok(initial.tags.every((tag) => tag.isPreset && tag.count === 0));

      // Attach two presets to qMed
      const t1 = await call(
        studentA,
        "traps.toggle_saved_item_tag($1::uuid, $2)",
        [qMed.id, "preset:high_yield"],
      );
      assert.equal(t1.attached, true);
      assert.deepEqual(t1.tags, ["preset:high_yield"]);

      const t2 = await call(
        studentA,
        "traps.toggle_saved_item_tag($1::uuid, $2)",
        [qMed.id, "preset:confusing"],
      );
      assert.equal(t2.attached, true);
      assert.equal(t2.tags.length, 2);

      const after = await call(studentA, "traps.list_bookmark_tags(null, $1)", [
        "any",
      ]);
      assert.equal(after.totalSaved, 3);
      assert.equal(after.untaggedCount, 2);
      assert.equal(
        after.tags.find((x) => x.key === "preset:high_yield").count,
        1,
      );
      assert.equal(
        after.tags.find((x) => x.key === "preset:confusing").count,
        1,
      );
    },
  );

  let customTagId;

  await t.test(
    "custom tag CRUD enforces 32-char limit, uniqueness, reserved labels, and 20-tag cap",
    async () => {
      await assert.rejects(
        call(studentA, "traps.create_bookmark_tag($1)", ["   "]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.create_bookmark_tag($1)", ["x".repeat(33)]),
        INVALID,
      );
      await assert.rejects(
        call(studentA, "traps.create_bookmark_tag($1)", ["High-yield"]),
        WRONG_STATE,
      );

      const created = await call(studentA, "traps.create_bookmark_tag($1)", [
        "  Pharma   drugs  ",
      ]);
      assert.equal(created.label, "Pharma drugs");
      assert.equal(created.isPreset, false);
      customTagId = created.key;

      // Duplicate (case-insensitive) rejected
      await assert.rejects(
        call(studentA, "traps.create_bookmark_tag($1)", ["pharma drugs"]),
        WRONG_STATE,
      );

      // Rename succeeds
      const renamed = await call(
        studentA,
        "traps.rename_bookmark_tag($1::uuid, $2)",
        [customTagId, "Pharma pearls"],
      );
      assert.equal(renamed.label, "Pharma pearls");

      // Attach custom tag to qPhr
      const attached = await call(
        studentA,
        "traps.toggle_saved_item_tag($1::uuid, $2)",
        [qPhr.id, customTagId],
      );
      assert.equal(attached.attached, true);
      assert.deepEqual(attached.tags, [customTagId]);

      // Student B cannot see or attach student A's custom tag
      await call(studentB, "traps.toggle_saved_item($1::uuid)", [qPhr.id]);
      await assert.rejects(
        call(studentB, "traps.toggle_saved_item_tag($1::uuid, $2)", [
          qPhr.id,
          customTagId,
        ]),
        WRONG_STATE,
      );

      // Enforce 20 custom tag cap on student B
      for (let i = 1; i <= 20; i++) {
        await call(studentB, "traps.create_bookmark_tag($1)", [`Tag ${i}`]);
      }
      await assert.rejects(
        call(studentB, "traps.create_bookmark_tag($1)", ["Tag 21"]),
        WRONG_STATE,
      );
    },
  );

  await t.test(
    "bank_page, bank_pool_count, bank_pool_source_counts, custom runs, and timed blocks filter by savedTags",
    async () => {
      // qMed has preset:high_yield + preset:confusing
      // qPhr has customTagId
      // qPat is untagged
      const highYieldPage = await call(
        studentA,
        "traps.bank_page($1::text[], null, $2::text[], $3, $4, null, null, 10, $5::text[])",
        [null, ["saved"], "any", SEED, ["preset:high_yield"]],
      );
      assert.deepEqual(
        highYieldPage.items.map((x) => x.itemId),
        [qMed.id],
      );

      const untaggedPage = await call(
        studentA,
        "traps.bank_page($1::text[], null, $2::text[], $3, $4, null, null, 10, $5::text[])",
        [null, ["saved"], "any", SEED, ["untagged"]],
      );
      assert.deepEqual(
        untaggedPage.items.map((x) => x.itemId),
        [qPat.id],
      );

      const unionPage = await call(
        studentA,
        "traps.bank_page($1::text[], null, $2::text[], $3, $4, null, null, 10, $5::text[])",
        [null, ["saved"], "any", SEED, ["preset:high_yield", customTagId]],
      );
      assert.deepEqual(
        unionPage.items.map((x) => x.itemId).sort(),
        [qMed.id, qPhr.id].sort(),
      );

      const counts = await call(
        studentA,
        "traps.bank_pool_source_counts(null, null, $1, $2::text[])",
        ["any", ["preset:high_yield"]],
      );
      assert.equal(counts.saved, 1);

      const run = await call(
        studentA,
        "traps.create_custom_run(null, $1::text[], $2, 20, null, $3::text[])",
        [["saved"], "any", ["preset:high_yield", customTagId]],
      );
      assert.deepEqual(
        run.savedTags,
        ["preset:high_yield", customTagId].sort(),
      );
      const fetchedRun = await call(
        studentA,
        "traps.get_custom_run($1::uuid)",
        [run.runId],
      );
      assert.deepEqual(
        fetchedRun.savedTags,
        ["preset:high_yield", customTagId].sort(),
      );

      const mock = await call(studentA, "traps.start_mock($1, $2::jsonb)", [
        "neet-pg",
        JSON.stringify({
          subjects: null,
          sources: ["saved"],
          difficulty: "any",
          savedTags: [customTagId],
          count: 10,
          durationMinutes: 15,
        }),
      ]);
      assert.equal(mock.totalItems, 1);
      assert.equal(mock.items[0].itemId, qPhr.id);
      assert.deepEqual(mock.customBlock.savedTags, [customTagId]);

      await call(studentA, "traps.submit_mock($1::uuid)", [mock.sessionId]);
      const review = await call(studentA, "traps.mock_review($1::uuid)", [
        mock.sessionId,
      ]);
      assert.equal(review[0].saved, true);
      assert.deepEqual(review[0].tags, [customTagId]);
    },
  );

  await t.test(
    "traps.answer projects tags on reveal, delete tag preserves bookmark, unsave cascades tags",
    async () => {
      const graded = await call(
        studentA,
        "traps.answer($1::uuid, $2::uuid, $3::int[], $4, $5, null, 2500)",
        [qMed.id, qMed.version_id, [1], "sure", "practice"],
      );
      assert.equal(graded.saved, true);
      assert.deepEqual([...graded.tags].sort(), [
        "preset:confusing",
        "preset:high_yield",
      ]);

      // Delete customTagId: qPhr remains saved, becomes untagged
      assert.equal(
        await call(studentA, "traps.delete_bookmark_tag($1::uuid)", [
          customTagId,
        ]),
        true,
      );
      const mapAfterDelete = await call(
        studentA,
        "traps.get_saved_item_tags($1::uuid[])",
        [[qPhr.id]],
      );
      assert.equal(mapAfterDelete[qPhr.id], undefined);
      const summaryAfterDelete = await call(
        studentA,
        "traps.list_bookmark_tags(null, $1)",
        ["any"],
      );
      assert.equal(summaryAfterDelete.totalSaved, 3);
      assert.equal(summaryAfterDelete.untaggedCount, 2);

      // Unsave qMed: cascades saved_item_tags cleanup
      assert.deepEqual(
        await call(studentA, "traps.toggle_saved_item($1::uuid)", [qMed.id]),
        { saved: false },
      );
      const { rows: leftover } = await db.query(
        "select * from traps.saved_item_tags where student_id = $1 and item_id = $2",
        [studentA, qMed.id],
      );
      assert.equal(leftover.length, 0);
    },
  );

  await t.test(
    "guest upgrade merges custom tags and item tag assignments; export/delete work cleanly",
    async () => {
      await call(guest, "traps.toggle_saved_item($1::uuid)", [qMed.id]);
      const guestTag = await call(guest, "traps.create_bookmark_tag($1)", [
        "Exam week",
      ]);
      await call(guest, "traps.toggle_saved_item_tag($1::uuid, $2)", [
        qMed.id,
        "preset:image_or_table",
      ]);
      await call(guest, "traps.toggle_saved_item_tag($1::uuid, $2)", [
        qMed.id,
        guestTag.key,
      ]);

      await call(guest, "traps.merge_guest_into_student($1::uuid)", [studentA]);

      const mergedTags = await call(
        studentA,
        "traps.list_bookmark_tags(null, $1)",
        ["any"],
      );
      const examWeek = mergedTags.tags.find(
        (x) => !x.isPreset && x.label === "Exam week",
      );
      assert.ok(examWeek);
      assert.equal(examWeek.count, 1);

      const itemTags = await call(
        studentA,
        "traps.get_saved_item_tags($1::uuid[])",
        [[qMed.id]],
      );
      assert.ok(itemTags[qMed.id].includes("preset:image_or_table"));
      assert.ok(itemTags[qMed.id].includes(examWeek.key));

      const exported = await call(studentA, "traps.export_my_data()");
      assert.ok(Array.isArray(exported.bookmarkTags));
      assert.ok(Array.isArray(exported.savedItemTags));
      assert.equal(exported.bookmarkTags.length, 1);
      assert.equal(exported.savedItemTags.length, 2);

      await call(studentA, "traps.delete_my_data()");
      const { rows: aTags } = await db.query(
        "select * from traps.bookmark_tags where student_id = $1",
        [studentA],
      );
      const { rows: aLinks } = await db.query(
        "select * from traps.saved_item_tags where student_id = $1",
        [studentA],
      );
      assert.equal(aTags.length, 0);
      assert.equal(aLinks.length, 0);
      // Student B's tags are untouched
      const { rows: bTags } = await db.query(
        "select * from traps.bookmark_tags where student_id = $1",
        [studentB],
      );
      assert.equal(bTags.length, 20);
    },
  );
});

test("UI and video backend wire bookmark tags across practice, mock review, BankHub, and SetBuilder", () => {
  const questionView = readFileSync(
    new URL("../components/student/QuestionView.tsx", import.meta.url),
    "utf8",
  );
  const mockReview = readFileSync(
    new URL("../components/student/MockReviewClient.tsx", import.meta.url),
    "utf8",
  );
  const bankHub = readFileSync(
    new URL("../components/student/BankHub.tsx", import.meta.url),
    "utf8",
  );
  const setBuilder = readFileSync(
    new URL("../components/student/SetBuilder.tsx", import.meta.url),
    "utf8",
  );
  const videoBackend = readFileSync(
    new URL("../video/src/data/backend.ts", import.meta.url),
    "utf8",
  );

  assert.match(questionView, /<BookmarkTagBar/);
  assert.match(mockReview, /<BookmarkTagBar/);
  assert.match(bankHub, /<ManageTagsSheet/);
  assert.match(bankHub, /<BookmarkTagBar/);
  assert.match(bankHub, /rd-saved-tags-strip/);
  assert.match(setBuilder, /Saved tags/);
  assert.match(setBuilder, /savedTags:\s*activeSavedTags/);
  assert.match(videoBackend, /listBookmarkTagsAction/);
  assert.match(videoBackend, /toggleSavedItemTagAction/);
});
