import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveReviewShortcut } from "../lib/review-shortcuts.mjs";
import { resolvePracticeShortcut } from "../lib/practice-session.mjs";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };
const WRONG_STATE = { code: "55000" };

const CONCEPTS = [
  {
    conceptId: "MED-note-1",
    subject: "Medicine",
    title: "Note Concept 1",
    aliases: [],
  },
  {
    conceptId: "PHR-note-2",
    subject: "Pharmacology",
    title: "Note Concept 2",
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
  mkQ("MED-note-1-q1", "MED-note-1"),
  mkQ("PHR-note-2-q1", "PHR-note-2"),
];

test("question notes CRUD, scoping, reveal/mock_review projection, and export/delete", async (t) => {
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
  const studentB = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["note-fixture", JSON.stringify(ENTRIES)],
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

  const qRows = (
    await db.query(
      "select item_id, version_id from traps.published where kind = 'question' order by item_id",
    )
  ).rows;
  assert.equal(qRows.length, 2);
  const [q1, q2] = qRows;

  await t.test(
    "save_question_note enforces student role, 1000-char cap, upsert, clear, and isolation",
    async () => {
      // Non-student denied
      await assert.rejects(
        call(rev1, "traps.save_question_note($1::uuid, $2)", [
          q1.item_id,
          "No access",
        ]),
        DENIED,
      );
      await assert.rejects(
        call(rev1, "traps.get_question_notes($1::uuid[])", [null]),
        DENIED,
      );

      // Unknown item rejected
      await assert.rejects(
        call(studentA, "traps.save_question_note($1::uuid, $2)", [
          crypto.randomUUID(),
          "Ghost item",
        ]),
        WRONG_STATE,
      );

      // Over 1000 chars rejected
      await assert.rejects(
        call(studentA, "traps.save_question_note($1::uuid, $2)", [
          q1.item_id,
          "x".repeat(1001),
        ]),
        INVALID,
      );

      // Create note (exactly 1000 chars succeeds)
      const maxNote = "a".repeat(1000);
      const created = await call(
        studentA,
        "traps.save_question_note($1::uuid, $2)",
        [q1.item_id, `  ${maxNote}  `],
      );
      assert.equal(created.itemId, q1.item_id);
      assert.equal(created.note, maxNote);
      assert.ok(created.updatedAt);

      // Update note
      const updated = await call(
        studentA,
        "traps.save_question_note($1::uuid, $2)",
        [q1.item_id, "Mnemonic: ABC rule"],
      );
      assert.equal(updated.note, "Mnemonic: ABC rule");

      // Student B sees no notes for Student A
      const bNotes = await call(
        studentB,
        "traps.get_question_notes($1::uuid[])",
        [null],
      );
      assert.deepEqual(bNotes, {});

      // Student B saves own note on q1
      await call(studentB, "traps.save_question_note($1::uuid, $2)", [
        q1.item_id,
        "Student B takeaway",
      ]);
      const aNotes = await call(
        studentA,
        "traps.get_question_notes($1::uuid[])",
        [[q1.item_id]],
      );
      assert.equal(aNotes[q1.item_id].note, "Mnemonic: ABC rule");
      assert.ok(aNotes[q1.item_id].createdAt);
      assert.ok(aNotes[q1.item_id].updatedAt);

      // Clear note with whitespace removes row
      const cleared = await call(
        studentA,
        "traps.save_question_note($1::uuid, $2)",
        [q1.item_id, "   "],
      );
      assert.equal(cleared.note, null);
      assert.equal(cleared.updatedAt, null);
      const aNotesAfter = await call(
        studentA,
        "traps.get_question_notes($1::uuid[])",
        [null],
      );
      assert.deepEqual(aNotesAfter, {});

      // Student B's note is untouched
      const bNotesAfter = await call(
        studentB,
        "traps.get_question_notes($1::uuid[])",
        [null],
      );
      assert.equal(bNotesAfter[q1.item_id].note, "Student B takeaway");
    },
  );

  await t.test(
    "traps.answer returns saved bookmark flag and personal note on reveal",
    async () => {
      await call(studentA, "traps.toggle_saved_item($1::uuid)", [q1.item_id]);
      await call(studentA, "traps.save_question_note($1::uuid, $2)", [
        q1.item_id,
        "Check K+ before insulin",
      ]);

      const graded = await call(
        studentA,
        "traps.answer($1::uuid, $2::uuid, $3::int[], 'sure', 'practice', $4::uuid)",
        [q1.item_id, q1.version_id, [1], crypto.randomUUID()],
      );
      assert.equal(graded.saved, true);
      assert.equal(graded.note, "Check K+ before insulin");

      const graded2 = await call(
        studentA,
        "traps.answer($1::uuid, $2::uuid, $3::int[], 'unsure', 'practice', $4::uuid)",
        [q2.item_id, q2.version_id, [0], crypto.randomUUID()],
      );
      assert.equal(graded2.saved, false);
      assert.equal(graded2.note, null);
    },
  );

  await t.test(
    "traps.mock_review includes saved status and personal note alongside versionId",
    async () => {
      const mock = await call(studentA, "traps.start_mock('neet-pg')");
      assert.ok(mock && mock.sessionId);

      const first = mock.items[0];
      await call(
        studentA,
        "traps.save_mock_answer($1::uuid,$2,$3::int[],$4,$5,$6)",
        [mock.sessionId, first.itemIndex, [0], "sure", false, true],
      );
      await call(studentA, "traps.submit_mock($1::uuid)", [mock.sessionId]);

      const review = await call(studentA, "traps.mock_review($1::uuid)", [
        mock.sessionId,
      ]);
      const item1 = review.find((r) => r.itemId === q1.item_id);
      const item2 = review.find((r) => r.itemId === q2.item_id);
      assert.ok(item1 && item2);
      assert.equal(item1.versionId, q1.version_id);
      assert.equal(item1.saved, true);
      assert.equal(item1.note, "Check K+ before insulin");
      assert.equal(item2.versionId, q2.version_id);
      assert.equal(item2.saved, false);
      assert.equal(item2.note, null);
    },
  );

  await t.test(
    "search_question_notes searches across note/title/stem, filters by subject, paginates beyond 10, and isolates students",
    async () => {
      // Non-student denied
      await assert.rejects(
        call(
          rev1,
          "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
          [null, null, null, null, 10],
        ),
        DENIED,
      );
      // Unpaired cursor rejected
      await assert.rejects(
        call(
          studentA,
          "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
          [null, null, new Date().toISOString(), null, 10],
        ),
        INVALID,
      );

      // Seed 12 additional questions (14 total) so we test pagination beyond 10 items.
      const extraEntries = [];
      for (let i = 2; i <= 13; i++) {
        const conceptId = i % 2 === 0 ? "MED-note-1" : "PHR-note-2";
        extraEntries.push(mkQ(`EXTRA-note-q${i}`, conceptId));
      }
      await as(
        agent,
        "recall_agent",
        "select * from study_api.import_draft_packet($1, $2::jsonb)",
        ["note-fixture-extra", JSON.stringify(extraEntries)],
      );
      const extraVersions = (
        await db.query(
          "select version_id from gate.draft_packet_entries where version_id <> all($1::uuid[])",
          [versions],
        )
      ).rows.map((r) => r.version_id);
      for (const v of extraVersions) {
        for (const r of [rev1, rev2]) {
          await as(
            r,
            "recall_web",
            "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
            [v, "approve", "Reviewed"],
          );
        }
        await as(
          lead,
          "recall_lead",
          "select study_api.attest_rights($1, $2)",
          [v, "Rights verified"],
        );
      }
      await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
        extraVersions,
      ]);

      const allQs = (
        await db.query(
          "select p.item_id, p.concept_id, c.subject from traps.published p join traps.concepts c on c.concept_id = p.concept_id where p.kind = 'question' order by p.item_id",
        )
      ).rows;
      assert.ok(
        allQs.length >= 12,
        `expected at least 12 questions, got ${allQs.length}`,
      );

      // Fresh student C writes 12 notes WITHOUT bookmarking any question.
      const studentC = await newId("student");
      const notedQs = allQs.slice(0, 12);
      for (let i = 0; i < notedQs.length; i++) {
        const q = notedQs[i];
        const text =
          i === 11
            ? "Deep-page glucagon mnemonic 100%_literal_match"
            : `Personal pearl #${i + 1} for ${q.subject}`;
        await call(studentC, "traps.save_question_note($1::uuid, $2)", [
          q.item_id,
          text,
        ]);
      }

      // 1. Cursor pagination beyond 10 items returns all 12 without duplicates or skips.
      const seen = [];
      let cursor = null;
      let pages = 0;
      while (true) {
        const page = await call(
          studentC,
          "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
          [null, null, cursor?.updatedAt ?? null, cursor?.itemId ?? null, 5],
        );
        pages++;
        assert.equal(page.totalNotes, 12);
        assert.equal(page.totalMatching, 12);
        for (const row of page.items) {
          seen.push(row);
          assert.equal(row.answerIndex, undefined);
          assert.equal(row.answerIndices, undefined);
          assert.equal(row.rationale, undefined);
        }
        if (!page.hasMore) break;
        assert.ok(
          page.nextCursor &&
            page.nextCursor.updatedAt &&
            page.nextCursor.itemId,
        );
        cursor = page.nextCursor;
        assert.ok(pages < 10);
      }
      assert.equal(pages, 3);
      assert.equal(seen.length, 12);
      assert.equal(new Set(seen.map((r) => r.itemId)).size, 12);
      // Most recently updated note is first.
      assert.equal(seen[0].itemId, notedQs[11].item_id);

      // 2. Search matches notes beyond page 1 and escapes LIKE wildcards.
      const hit = await call(
        studentC,
        "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
        ["100%_literal", null, null, null, 10],
      );
      assert.equal(hit.totalMatching, 1);
      assert.equal(hit.totalNotes, 12);
      assert.equal(hit.items[0].itemId, notedQs[11].item_id);

      // Non-matching escaped literal should not match as wildcard.
      const missWildcard = await call(
        studentC,
        "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
        ["100X_literal", null, null, null, 10],
      );
      assert.equal(missWildcard.totalMatching, 0);

      // 3. Subject filter scopes results accurately.
      const medExpected = notedQs.filter(
        (q) => q.subject === "Medicine",
      ).length;
      const medPage = await call(
        studentC,
        "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
        [null, "Medicine", null, null, 20],
      );
      assert.equal(medPage.totalMatching, medExpected);
      assert.equal(medPage.totalNotes, 12);
      assert.ok(medPage.items.every((r) => r.subject === "Medicine"));

      // 4. Student B cannot see student C's notes.
      const bSearch = await call(
        studentB,
        "traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5)",
        ["glucagon", null, null, null, 10],
      );
      assert.equal(bSearch.totalMatching, 0);

      // 5. noted source works in bank_pool_source_counts, bank_source_counts, bank_page, create_custom_run, and start_mock.
      const poolCounts = await call(
        studentC,
        "traps.bank_pool_source_counts(null, null, $1)",
        ["any"],
      );
      assert.equal(poolCounts.noted, 12);
      assert.equal(poolCounts.saved, 0);
      const legacyCounts = await call(
        studentC,
        "traps.bank_source_counts(null)",
      );
      assert.equal(legacyCounts.noted, 12);

      const seed = "0123456789abcdef0123456789abcdef";
      const notedPage = await call(
        studentC,
        "traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)",
        [["Medicine"], null, ["noted"], "any", seed, null, null, 10],
      );
      assert.equal(notedPage.remainingFromPosition, medExpected);
      assert.ok(notedPage.items.every((it) => it.subject === "Medicine"));

      const customRun = await call(
        studentC,
        "traps.create_custom_run($1::text[],$2::text[],$3,$4,$5)",
        [["Medicine"], ["noted"], "any", 10, null],
      );
      assert.deepEqual(customRun.sources, ["noted"]);

      const timedBlock = await call(
        studentC,
        "traps.start_mock($1, $2::jsonb)",
        [
          "neet-pg",
          JSON.stringify({
            subjects: ["Medicine"],
            sources: ["noted"],
            difficulty: "any",
            count: 5,
            durationMinutes: 10,
          }),
        ],
      );
      assert.ok(timedBlock && timedBlock.sessionId);
      const medNotedIds = new Set(
        notedQs.filter((q) => q.subject === "Medicine").map((q) => q.item_id),
      );
      assert.ok(timedBlock.items.length > 0 && timedBlock.items.length <= 5);
      assert.ok(timedBlock.items.every((it) => medNotedIds.has(it.itemId)));
      await call(studentC, "traps.submit_mock($1::uuid)", [
        timedBlock.sessionId,
      ]);

      // Clearing a note updates noted count and removes it from search results.
      await call(studentC, "traps.save_question_note($1::uuid, $2)", [
        notedQs[11].item_id,
        "",
      ]);
      const afterClearCounts = await call(
        studentC,
        "traps.bank_pool_source_counts(null, null, $1)",
        ["any"],
      );
      assert.equal(afterClearCounts.noted, 11);
    },
  );

  await t.test(
    "export_my_data includes questionNotes and delete_my_data removes them for that student only",
    async () => {
      const exported = await call(studentA, "traps.export_my_data()");
      assert.ok(Array.isArray(exported.questionNotes));
      assert.equal(exported.questionNotes.length, 1);
      assert.equal(exported.questionNotes[0].itemId, q1.item_id);
      assert.equal(exported.questionNotes[0].note, "Check K+ before insulin");
      assert.ok(exported.questionNotes[0].createdAt);
      assert.ok(exported.questionNotes[0].updatedAt);

      await call(studentA, "traps.delete_my_data()");
      const afterDelete = await call(studentA, "traps.export_my_data()");
      assert.deepEqual(afterDelete.questionNotes, []);

      const remainingSaved = (
        await db.query(
          "select count(*)::int as c from traps.saved_items where student_id = $1",
          [studentA],
        )
      ).rows[0].c;
      assert.equal(remainingSaved, 0);

      // Student B's note remains intact
      const bExport = await call(studentB, "traps.export_my_data()");
      assert.equal(bExport.questionNotes.length, 1);
      assert.equal(bExport.questionNotes[0].note, "Student B takeaway");
    },
  );
});

test("single-key practice shortcuts (Z, B, Shift+S, Enter) are disabled while focus is inside the note textarea", () => {
  const revealState = {
    phase: "reveal",
    optionCount: 4,
    hasSelection: true,
    canUndo: true,
    canBury: true,
    canSuspend: true,
  };

  // Sanity check: outside editable fields, shortcuts work
  assert.deepEqual(
    resolveReviewShortcut({ key: "z", isEditableTarget: false }, revealState),
    { type: "undo" },
  );
  assert.deepEqual(
    resolveReviewShortcut({ key: "b", isEditableTarget: false }, revealState),
    { type: "bury" },
  );
  assert.deepEqual(
    resolveReviewShortcut(
      { key: "S", shiftKey: true, isEditableTarget: false },
      revealState,
    ),
    { type: "suspend" },
  );
  assert.deepEqual(
    resolveReviewShortcut(
      { key: "Enter", isEditableTarget: false },
      revealState,
    ),
    { type: "next" },
  );

  // Inside note textarea (isEditableTarget: true), all single-key shortcuts are suppressed
  for (const evt of [
    { key: "z", isEditableTarget: true },
    { key: "b", isEditableTarget: true },
    { key: "S", shiftKey: true, isEditableTarget: true },
    { key: "Enter", isEditableTarget: true },
  ]) {
    assert.equal(resolveReviewShortcut(evt, revealState), null);
  }

  // Same for resolvePracticeShortcut with isTextField: true
  const practiceBase = {
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    isTextField: true,
    isInteractive: false,
    isRadio: false,
    revealed: true,
    locked: false,
    optionCount: 4,
    askConfidence: true,
    selectedCount: 1,
    shortcutsEnabled: true,
  };
  assert.equal(
    resolvePracticeShortcut({ ...practiceBase, key: "Enter" }),
    null,
  );
  assert.equal(
    resolvePracticeShortcut({ ...practiceBase, key: "a", revealed: false }),
    null,
  );
});

test("UI components wire Note controls across PracticeSessionShell, QuestionView, MockReviewClient, and BankHub", () => {
  const shell = readFileSync(
    new URL("../components/student/PracticeSessionShell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(shell, /onToggleNote/);
  const footer = readFileSync(
    new URL("../components/student/PracticeStickyFooter.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    footer,
    /hasNote\s*\?\s*['"]Edit note['"]\s*:\s*['"]Add note['"]/,
  );

  const qv = readFileSync(
    new URL("../components/student/QuestionView.tsx", import.meta.url),
    "utf8",
  );
  assert.match(qv, /QuestionNoteEditor/);
  assert.match(qv, /QuestionNotePreview/);

  const mockReview = readFileSync(
    new URL("../components/student/MockReviewClient.tsx", import.meta.url),
    "utf8",
  );
  assert.match(mockReview, /toggleSavedItemAction/);
  assert.match(mockReview, /saveQuestionNoteAction/);
  assert.match(
    mockReview,
    /<QuestionIssueForm itemId=\{it\.itemId\} versionId=\{it\.versionId\} \/>/,
  );

  const bankHub = readFileSync(
    new URL("../components/student/BankHub.tsx", import.meta.url),
    "utf8",
  );
  assert.match(bankHub, /id:\s*['"]notes['"],\s*label:\s*['"]Notes['"]/);
  assert.match(bankHub, /searchQuestionNotesAction/);
  assert.match(bankHub, /QuestionNoteEditor/);
  assert.match(bankHub, /QuestionNotePreview/);

  const setBuilder = readFileSync(
    new URL("../components/student/SetBuilder.tsx", import.meta.url),
    "utf8",
  );
  assert.match(setBuilder, /id:\s*['"]noted['"],\s*label:\s*['"]Has note['"]/);
});

test("QuestionNoteEditor uses Save & close, Cancel dirty-draft guard, server-confirmed Clear, and assertive error announcements", () => {
  const editor = readFileSync(
    new URL("../components/student/QuestionNoteEditor.tsx", import.meta.url),
    "utf8",
  );
  // Save & close + Cancel replace Save note + Done
  assert.match(editor, /Save &amp; close/);
  assert.match(editor, /\bCancel\b/);
  assert.doesNotMatch(editor, />\s*Done\s*</);
  assert.doesNotMatch(editor, />\s*Save note\s*</);

  // Save & close closes only after server confirms success
  assert.match(
    editor,
    /const ok = await onSave\(trimmed\);[\s\S]*if \(ok\)[\s\S]*onClose\?\.\(\);/,
  );

  // Dirty-draft confirmation strip with Keep editing (restoring focus) and Discard
  assert.match(editor, /Unsaved changes/);
  assert.match(editor, /Keep editing/);
  assert.match(editor, /Discard/);
  assert.match(editor, /textareaRef\.current\?\.focus\(\)/);

  // handleClear awaits server confirmation before clearing draft when hasSavedNote
  const clearBlock = editor.match(
    /async function handleClear\(\)\s*\{[\s\S]*?\n  \}/,
  );
  assert.ok(clearBlock, "handleClear function should exist");
  const clearBody = clearBlock[0];
  const awaitIdx = clearBody.search(/await onSave\(['"]['"]\)/);
  const clearDraftAfterAwaitOffset =
    awaitIdx > 0
      ? clearBody.slice(awaitIdx).search(/setDraft\(['"]['"]\)/)
      : -1;
  assert.ok(
    awaitIdx > 0 && clearDraftAfterAwaitOffset > 0,
    'handleClear must await onSave("") before clearing draft for saved notes',
  );

  // Assertive error announcements fire via reactive effect rather than stale closure
  assert.match(editor, /failedAttempt > announcedAttemptRef\.current && error/);
  assert.match(editor, /announceAssertive\(error\)/);
});

test("BankHub marks a saved question's note as known only after a successful fetch and offers Retry notes", () => {
  const bankHub = readFileSync(
    new URL("../components/student/BankHub.tsx", import.meta.url),
    "utf8",
  );
  const notesEffect = bankHub.match(
    /void fetchNotes\(missingIds\)[\s\S]*?return \(\) => \{/,
  );
  assert.ok(notesEffect, "fetchNotes effect should exist in BankHub");
  const okCheckIdx = notesEffect[0].indexOf("if (!res.ok)");
  const knownIdx = notesEffect[0].indexOf("fetchedNoteIdsRef.current.add(id)");
  assert.ok(
    okCheckIdx > 0 && knownIdx > okCheckIdx,
    "a note must be marked fetched only after checking res.ok",
  );

  assert.match(bankHub, /Retry notes/);
  // Editing before the note is known would overwrite an existing note with a blank one.
  assert.match(bankHub, /const noteKnown = item\.itemId in notesByItemId;/);
  assert.match(bankHub, /disabled=\{!noteKnown\}/);
});

test("usePracticeSession surfaces toggleSavedItemAction errors and wires saveError to QuestionView across practice modes", () => {
  const hook = readFileSync(
    new URL("../components/student/usePracticeSession.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    hook,
    /const \[saveError, setSaveError\] = useState<string \| null>\(null\)/,
  );
  assert.match(
    hook,
    /if \(!r\.ok\) \{\s*setSaveError\(r\.message\);\s*announceAssertive\(r\.message\);\s*return;\s*\}/,
  );

  const shell = readFileSync(
    new URL("../components/student/PracticeSessionShell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(shell, /saveError=\{saveError\}/);

  const qv = readFileSync(
    new URL("../components/student/QuestionView.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    qv,
    /saveError \? \(\s*<p className="mp-note-panel__error ui-small" role="alert">\s*\{saveError\}\s*<\/p>/,
  );

  for (const flow of ["QuizFlow.tsx", "StudyFlow.tsx", "HuntFlow.tsx"]) {
    const content = readFileSync(
      new URL(`../components/student/${flow}`, import.meta.url),
      "utf8",
    );
    assert.match(
      content,
      /saveError=\{session\.saveError\}/,
      `${flow} must pass session.saveError`,
    );
  }
});
