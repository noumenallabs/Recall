import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";

const DENIED = { code: "42501" };
const INVALID = { code: "22023" };

const CONCEPTS = [
  ...Array.from({ length: 5 }, (_, i) => ({
    conceptId: `MED-pg-${i + 1}`,
    subject: "Medicine",
    title: `Medicine Paging ${i + 1}`,
    aliases: [],
  })),
  ...Array.from({ length: 2 }, (_, i) => ({
    conceptId: `PHR-pg-${i + 1}`,
    subject: "Pharmacology",
    title: `Pharmacology Paging ${i + 1}`,
    aliases: [],
  })),
];

const mkQ = (itemId, conceptId) => ({
  kind: "question",
  tier: "C",
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `A 44-year-old patient presents with ${itemId}. What is the best next step?`,
    options: [0, 1, 2, 3].map((i) => ({
      text: `Option ${i} for ${itemId}`,
      rationale: `Rationale ${i}`,
    })),
    answerIndex: 1,
    anchors: [],
  },
});

// 25 Medicine questions (5 concepts × 5) + 6 Pharmacology questions (2 concepts × 3) = 31 questions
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
  ...CONCEPTS.slice(0, 5).flatMap((c) =>
    [1, 2, 3, 4, 5].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId)),
  ),
  ...CONCEPTS.slice(5).flatMap((c) =>
    [1, 2, 3].map((n) => mkQ(`${c.conceptId}-q${n}`, c.conceptId)),
  ),
];

test("question-sets paging SQL (docs/QUESTION-SETS-PAGING.md)", async (t) => {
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
  const s1 = await newId("student");
  const s2 = await newId("student");

  await as(agent, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify(CONCEPTS),
  ]);
  await as(
    agent,
    "recall_agent",
    "select * from study_api.import_draft_packet($1, $2::jsonb)",
    ["paging-fixture", JSON.stringify(ENTRIES)],
  );
  const entries = (
    await db.query("select item_id, version_id from gate.draft_packet_entries")
  ).rows;
  const versionByItem = new Map(entries.map((r) => [r.item_id, r.version_id]));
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
      "select item_id, version_id, concept_id from traps.published where kind = 'question' order by item_id",
    )
  ).rows;
  assert.equal(qRows.length, 31);

  const answer = (who, item, chosen, confidence = "sure", mode = "practice") =>
    call(who, "traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid)", [
      item,
      versionByItem.get(item),
      [chosen],
      confidence,
      mode,
      null,
    ]);

  const fetchPage = (
    who,
    {
      subjects = null,
      concept = null,
      sources = ["all"],
      difficulty = "any",
      seed,
      afterHash = null,
      afterId = null,
      limit = 10,
    },
  ) =>
    call(
      who,
      "traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8)",
      [subjects, concept, sources, difficulty, seed, afterHash, afterId, limit],
    );

  const drainAll = async (who, opts) => {
    const seen = [];
    let afterHash = null;
    let afterId = null;
    let guard = 0;
    while (guard++ < 50) {
      const page = await fetchPage(who, { ...opts, afterHash, afterId });
      for (const item of page.items) seen.push(item);
      if (!page.hasMore) break;
      const [h, id] = page.nextCursor.split(".");
      afterHash = h;
      afterId = id;
    }
    return seen;
  };

  await t.test(
    "1. Paging through a whole scope returns every question exactly once and never leaks keys",
    async () => {
      const seed = "0123456789abcdef0123456789abcdef";
      const medAll = await drainAll(s1, {
        subjects: ["Medicine"],
        sources: ["all"],
        seed,
        limit: 10,
      });
      assert.equal(medAll.length, 25);
      assert.equal(new Set(medAll.map((x) => x.itemId)).size, 25);
      assert.ok(!JSON.stringify(medAll).includes("answerIndex"));
      assert.ok(!JSON.stringify(medAll).includes("Rationale"));

      const fullBank = await drainAll(s1, {
        subjects: null,
        sources: ["all"],
        seed,
        limit: 10,
      });
      assert.equal(fullBank.length, 31);
      assert.equal(new Set(fullBank.map((x) => x.itemId)).size, 31);

      // posHash is the cursor: 32 hex characters whose text order is the serve order, so a cursor
      // taken from any question resumes right after it.
      for (const run of [medAll, fullBank]) {
        for (const item of run) assert.match(item.posHash, /^[0-9a-f]{32}$/);
        for (let i = 1; i < run.length; i++) {
          const a = run[i - 1].posHash + run[i - 1].itemId;
          const b = run[i].posHash + run[i].itemId;
          assert.ok(a < b, `posHash order breaks at ${i}`);
        }
      }
      // Seeds whose halves set the sign bit (hex 8-f) must still order correctly.
      const highSeed = "fedcba9876543210f0e1d2c3b4a59687";
      const high = await drainAll(s1, {
        subjects: null,
        sources: ["all"],
        seed: highSeed,
        limit: 7,
      });
      assert.equal(high.length, 31);
      assert.equal(new Set(high.map((x) => x.itemId)).size, 31);
      for (let i = 1; i < high.length; i++)
        assert.ok(
          high[i - 1].posHash < high[i].posHash ||
            (high[i - 1].posHash === high[i].posHash &&
              high[i - 1].itemId < high[i].itemId),
        );
    },
  );

  await t.test(
    "2. Same seed gives same order; different seed gives different order",
    async () => {
      const seedA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      const seedB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
      const runA1 = await drainAll(s1, {
        subjects: ["Medicine"],
        sources: ["all"],
        seed: seedA,
      });
      const runA2 = await drainAll(s1, {
        subjects: ["Medicine"],
        sources: ["all"],
        seed: seedA,
      });
      const runB = await drainAll(s1, {
        subjects: ["Medicine"],
        sources: ["all"],
        seed: seedB,
      });

      assert.deepEqual(
        runA1.map((x) => x.itemId),
        runA2.map((x) => x.itemId),
      );
      assert.notDeepEqual(
        runA1.map((x) => x.itemId),
        runB.map((x) => x.itemId),
      );
      assert.deepEqual(
        new Set(runA1.map((x) => x.itemId)),
        new Set(runB.map((x) => x.itemId)),
      );
    },
  );

  await t.test(
    "3. Answering mid-run (including Unseen) causes no skip and no repeat",
    async () => {
      const who = await newId("student");
      const seed = "11112222333344445555666677778888";
      const expectedOrder = (
        await drainAll(who, {
          subjects: ["Medicine"],
          sources: ["unseen"],
          seed,
        })
      ).map((x) => x.itemId);
      assert.equal(expectedOrder.length, 25);

      const served = [];
      let afterHash = null;
      let afterId = null;
      while (true) {
        const page = await fetchPage(who, {
          subjects: ["Medicine"],
          sources: ["unseen"],
          seed,
          afterHash,
          afterId,
          limit: 10,
        });
        for (const item of page.items) {
          served.push(item.itemId);
          // Answer every question as we go — removing it from "unseen" mid-run!
          await answer(who, item.itemId, 1, "sure");
        }
        if (!page.hasMore) break;
        [afterHash, afterId] = page.nextCursor.split(".");
      }

      assert.deepEqual(served, expectedOrder);
      // Starting a fresh unseen run now returns 0 items
      const afterDone = await fetchPage(who, {
        subjects: ["Medicine"],
        sources: ["unseen"],
        seed,
      });
      assert.equal(afterDone.items.length, 0);
      assert.equal(afterDone.remainingFromPosition, 0);
      assert.equal(afterDone.hasMore, false);
    },
  );

  await t.test(
    '4. "N left" after any position equals the number of questions the remaining pages serve',
    async () => {
      const who = await newId("student");
      const seed = "abcdef0123456789abcdef0123456789";
      const full = await drainAll(who, {
        subjects: ["Medicine"],
        sources: ["all"],
        seed,
      });
      assert.equal(full.length, 25);

      // Check at start (null cursor) and at positions 0, 6, 9, 19, 24
      for (const pos of [null, 0, 6, 9, 19, 24]) {
        const afterHash = pos === null ? null : full[pos].posHash;
        const afterId = pos === null ? null : full[pos].itemId;
        const expectedRemaining = pos === null ? 25 : 25 - (pos + 1);

        const page = await fetchPage(who, {
          subjects: ["Medicine"],
          sources: ["all"],
          seed,
          afterHash,
          afterId,
          limit: 10,
        });
        const countRpc = await call(
          who,
          "traps.bank_pool_count($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid)",
          [["Medicine"], null, ["all"], "any", seed, afterHash, afterId],
        );

        assert.equal(page.remainingFromPosition, expectedRemaining);
        assert.equal(countRpc, expectedRemaining);

        // Drain remaining pages from this exact position and verify count matches
        let servedAfter = [...page.items];
        let cur = page.nextCursor;
        let more = page.hasMore;
        while (more) {
          const [h, id] = cur.split(".");
          const next = await fetchPage(who, {
            subjects: ["Medicine"],
            sources: ["all"],
            seed,
            afterHash: h,
            afterId: id,
            limit: 10,
          });
          servedAfter = servedAfter.concat(next.items);
          cur = next.nextCursor;
          more = next.hasMore;
        }
        assert.equal(servedAfter.length, expectedRemaining);
      }
    },
  );

  await t.test(
    "5. Held baseline and recheck questions never appear in pages or source counts",
    async () => {
      const who = await newId("student");
      const seed = "99998888777766665555444433332222";
      // Start an unfinished baseline holding 4 questions
      const heldIds = qRows.slice(0, 4).map((r) => r.item_id);
      const heldVers = qRows.slice(0, 4).map((r) => r.version_id);
      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp())`,
        [who, heldIds, heldVers],
      );
      const heldSet = new Set(heldIds);

      const pages = await drainAll(who, {
        subjects: null,
        sources: ["all"],
        seed,
      });
      assert.equal(pages.length, 31 - 4);
      assert.ok(pages.every((x) => !heldSet.has(x.itemId)));

      const srcCounts = await call(
        who,
        "traps.bank_pool_source_counts($1::text[],$2,$3)",
        [null, null, "any"],
      );
      assert.equal(srcCounts.all, 31 - 4);
      assert.equal(srcCounts.unseen, 31 - 4);

      // Finish baseline and open an unfinished recheck holding 3 different questions
      await db.query(
        "update traps.diagnostics set finished_at = clock_timestamp() where student_id = $1 and kind = 'baseline'",
        [who],
      );
      const recheckIds = qRows.slice(5, 8).map((r) => r.item_id);
      const recheckVers = qRows.slice(5, 8).map((r) => r.version_id);
      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'recheck', $2::uuid[], $3::uuid[], clock_timestamp())`,
        [who, recheckIds, recheckVers],
      );
      const recheckSet = new Set(recheckIds);
      const afterRecheck = await drainAll(who, {
        subjects: null,
        sources: ["all"],
        seed,
      });
      assert.equal(afterRecheck.length, 31 - 3);
      assert.ok(afterRecheck.every((x) => !recheckSet.has(x.itemId)));
      // Previously held baseline items are now back
      assert.ok(
        heldIds.every((id) => afterRecheck.some((x) => x.itemId === id)),
      );
    },
  );

  await t.test(
    "5b. Every source count equals what that source serves; the fast path matches the shared flags",
    async () => {
      const who = await newId("student");
      const seed = "abcdefabcdefabcdefabcdefabcdef01";
      const [a, b, c, d, e] = qRows.map((r) => r.item_id);
      await answer(who, a, 0, "unsure"); // wrong
      await answer(who, b, 1, "guess"); // guessed right
      await answer(who, c, 0, "sure"); // confident miss (and wrong)
      await answer(who, d, 1, "sure"); // right, scheduled
      await call(who, "traps.toggle_saved_item($1::uuid)", [e]);
      await call(who, "traps.save_question_note($1::uuid, $2)", [
        a,
        "Mnemonic for question A",
      ]);
      const counts = await call(
        who,
        "traps.bank_pool_source_counts($1::text[],$2,$3)",
        [null, null, "any"],
      );
      for (const source of [
        "unseen",
        "wrong",
        "guessed_right",
        "confident_miss",
        "due_week",
        "saved",
        "noted",
        "all",
      ]) {
        const served = await drainAll(who, { sources: [source], seed });
        assert.equal(served.length, counts[source], `source ${source}`);
      }
      assert.equal(counts.wrong, 2);
      assert.equal(counts.guessed_right, 1);
      assert.equal(counts.confident_miss, 1);
      assert.equal(counts.saved, 1);
      assert.equal(counts.noted, 1);
      assert.equal(counts.unseen, 31 - 4);
      // "all" takes the fast path; it must serve exactly the shared definition's unheld rows.
      const flagged = (
        await db.query(
          "select count(*)::int n from traps.bank_pool_flags($1, null, null, $2) where not held",
          [who, "any"],
        )
      ).rows[0].n;
      assert.equal(counts.all, flagged);
    },
  );

  await t.test(
    "5c. An empty run reports how many questions in scope a baseline holds",
    async () => {
      const who = await newId("student");
      const seed = "0123456789abcdef0123456789abcdef";
      const inConcept = (
        await db.query(
          "select item_id, version_id from traps.published where kind = 'question' and concept_id = 'MED-pg-1'",
        )
      ).rows;
      await db.query(
        `insert into traps.diagnostics (student_id, kind, item_ids, version_ids, started_at)
       values ($1, 'baseline', $2::uuid[], $3::uuid[], clock_timestamp())`,
        [
          who,
          inConcept.map((r) => r.item_id),
          inConcept.map((r) => r.version_id),
        ],
      );
      const page = await fetchPage(who, {
        concept: "MED-pg-1",
        sources: ["all"],
        seed,
      });
      assert.equal(page.items.length, 0);
      assert.equal(page.heldInScope, inConcept.length);
      const other = await fetchPage(who, {
        concept: "MED-pg-2",
        sources: ["all"],
        seed,
      });
      assert.ok(other.items.length > 0);
      assert.equal(other.heldInScope, 0);
    },
  );

  await t.test(
    "5d. Pool helpers stay inlinable (fast on the whole bank) and closed to app roles",
    async () => {
      const rows = (
        await db.query(`select p.proname, l.lanname, p.prosecdef, p.proconfig, p.provolatile,
        has_function_privilege('recall_web', p.oid, 'execute') web
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
      where n.nspname = 'traps' and p.proname in ('bank_pool', 'bank_pool_flags')`)
      ).rows;
      assert.equal(rows.length, 2);
      for (const r of rows) {
        // Postgres only inlines a SQL set-returning function with no SECURITY DEFINER and no SET clause.
        assert.equal(r.lanname, "sql", r.proname);
        assert.equal(r.prosecdef, false, r.proname);
        assert.equal(r.proconfig, null, r.proname);
        assert.notEqual(r.provolatile, "v", r.proname);
        assert.equal(r.web, false, r.proname);
      }
      // The app reaches Postgres through a pooler, so a cached generic plan (planned without the
      // student's filters, about 1 s on the whole bank) would take over after five calls.
      const pub = (
        await db.query(`select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'traps' and p.proname in ('bank_page', 'bank_pool_count', 'bank_pool_source_counts')`)
      ).rows;
      assert.equal(pub.length, 3);
      for (const r of pub)
        assert.ok(
          (r.proconfig ?? []).includes("plan_cache_mode=force_custom_plan"),
          r.proname,
        );

      const who = await newId("student");
      await assert.rejects(
        call(who, "traps.bank_pool_flags($1::uuid, null, null, $2)", [
          who,
          "any",
        ]),
        /permission denied/,
      );
      await assert.rejects(
        call(who, "traps.bank_page(null, null, array[$1], $2, $3)", [
          "nope",
          "any",
          "abcdefabcdefabcdefabcdefabcdef01",
        ]),
        /invalid source filter/,
      );
      await assert.rejects(
        call(who, "traps.bank_pool_source_counts(null, null, $1)", ["extreme"]),
        /invalid difficulty/,
      );
    },
  );

  await t.test(
    "6. Question published mid-run sorting before position is skipped in that run, served in a new run",
    async () => {
      const who = await newId("student");
      const seed = "deadbeefdeadbeefdeadbeefdeadbeef";
      const initial = await drainAll(who, {
        subjects: ["Pharmacology"],
        sources: ["all"],
        seed,
      });
      assert.equal(initial.length, 6);

      // Pick a resume position near the end (index 4 of 6 -> 1 item left)
      const resumeItem = initial[4];

      // Draft and release a new Pharmacology question, choosing a seed or checking its hash relative to resumeItem.
      // We create enough candidates (up to 10) until one hashes strictly before resumeItem.posHash,
      // or simply test with the one that sorts before resumeItem.posHash.
      const extraEntry = mkQ("PHR-pg-1-midrun", "PHR-pg-1");
      const itemId = (
        await as(
          agent,
          "recall_agent",
          "select study_api.draft($1, $2, $3, $4::jsonb)",
          ["question", "C", "normal", JSON.stringify(extraEntry.body)],
        )
      ).rows[0].draft;
      const verId = (
        await db.query(
          "select current_version_id from gate.items where id = $1",
          [itemId],
        )
      ).rows[0].current_version_id;
      for (const r of [rev1, rev2]) {
        await as(
          r,
          "recall_web",
          "select study_api.submit_review($1, $2, $3, array[true,true,true], 14)",
          [verId, "approve", "Midrun review"],
        );
      }
      await as(lead, "recall_lead", "select study_api.attest_rights($1, $2)", [
        verId,
        "Rights verified",
      ]);
      await as(lead, "recall_lead", "select study_api.release($1::uuid[])", [
        [...versions, verId],
      ]);

      // Find a seed where the newly published item sorts strictly before the last item in Pharmacology,
      // then resume at that later item's position.
      let chosenSeed = null;
      let resumeAfter = null;
      for (let i = 0; i < 40; i++) {
        const candidateSeed = i.toString(16).padStart(32, "0");
        const ordered = await drainAll(who, {
          subjects: ["Pharmacology"],
          sources: ["all"],
          seed: candidateSeed,
        });
        const idx = ordered.findIndex((x) => x.itemId === itemId);
        if (idx >= 0 && idx < ordered.length - 2) {
          chosenSeed = candidateSeed;
          resumeAfter = ordered[idx + 1];
          break;
        }
      }
      assert.ok(
        chosenSeed && resumeAfter,
        "found a seed where mid-run item sorts before resume position",
      );

      // Resuming after resumeAfter in the same run must NOT serve the earlier-sorting mid-run item
      const remainder = await fetchPage(who, {
        subjects: ["Pharmacology"],
        sources: ["all"],
        seed: chosenSeed,
        afterHash: resumeAfter.posHash,
        afterId: resumeAfter.itemId,
        limit: 10,
      });
      assert.ok(remainder.items.every((x) => x.itemId !== itemId));

      // A new run (null cursor, or new seed) DOES include the newly published item
      const freshRun = await drainAll(who, {
        subjects: ["Pharmacology"],
        sources: ["all"],
        seed: chosenSeed,
      });
      assert.equal(freshRun.length, 7);
      assert.ok(freshRun.some((x) => x.itemId === itemId));
    },
  );

  await t.test(
    "7. Role checks, bad seeds, bad positions, bad sizes, and server-saved set_size",
    async () => {
      const validSeed = "00112233445566778899aabbccddeeff";
      const validUuid = crypto.randomUUID();

      // Non-student roles denied
      await assert.rejects(fetchPage(rev1, { seed: validSeed }), DENIED);
      await assert.rejects(fetchPage(lead, { seed: validSeed }), DENIED);
      await assert.rejects(call(rev1, "traps.get_set_size()"), DENIED);
      await assert.rejects(call(rev1, "traps.set_set_size($1)", [10]), DENIED);

      // Bad seeds refused
      for (const badSeed of [
        null,
        "",
        "abc",
        "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
        "00112233445566778899AABBCCDDEEFF",
      ]) {
        await assert.rejects(fetchPage(s1, { seed: badSeed }), INVALID);
      }

      // Bad positions refused (half cursor or invalid hex)
      await assert.rejects(
        fetchPage(s1, { seed: validSeed, afterHash: validSeed, afterId: null }),
        INVALID,
      );
      await assert.rejects(
        fetchPage(s1, { seed: validSeed, afterHash: null, afterId: validUuid }),
        INVALID,
      );
      await assert.rejects(
        fetchPage(s1, {
          seed: validSeed,
          afterHash: "not-hex",
          afterId: validUuid,
        }),
        INVALID,
      );

      // Bad page sizes refused (< 1, > 10, null)
      for (const badLimit of [0, -1, 11, 50, null]) {
        await assert.rejects(
          fetchPage(s1, { seed: validSeed, limit: badLimit }),
          INVALID,
        );
      }

      // Server-saved checkpoint size: defaults to 20, accepts 10/20/50, rejects others, isolated per student
      assert.equal(await call(s1, "traps.get_set_size()"), 20);
      assert.equal(await call(s1, "traps.set_set_size($1)", [50]), 50);
      assert.equal(await call(s1, "traps.get_set_size()"), 50);
      assert.equal(await call(s2, "traps.get_set_size()"), 20);
      assert.equal(await call(s1, "traps.set_set_size($1)", [10]), 10);
      for (const badSize of [0, 5, 15, 30, 100, null]) {
        await assert.rejects(
          call(s1, "traps.set_set_size($1)", [badSize]),
          INVALID,
        );
      }
    },
  );
});
