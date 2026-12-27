import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCatalog } from "../scripts/build-concept-index.mjs";

const { getEmbeddedConceptPhrases } = await import("../lib/concept-search.ts");
const {
  MAX_IMPORT_ROWS,
  deterministicRequestKey,
  matchImportRows,
  matchSubjectHint,
  parseAnkiTsv,
  parseGtBulkInput,
  stripHtmlAndMarkup,
  submitBatchEntries,
  supplementUnmatchedWithReleased,
} = await import("../lib/bulk-import.ts");

const SUBJECTS = [
  "Anatomy",
  "Physiology",
  "Biochemistry",
  "Pathology",
  "Microbiology",
  "Pharmacology",
  "Forensic Medicine",
  "Community Medicine",
  "ENT",
  "Ophthalmology",
  "Medicine",
  "Surgery",
  "Obstetrics & Gynaecology",
  "Pediatrics",
  "Orthopaedics",
  "Dermatology",
  "Psychiatry",
  "Anaesthesia",
  "Radiology",
];

const TEST_INDEX = [
  {
    id: "MED-wenckebach",
    t: "Mobitz type I (Wenckebach) block",
    s: "Medicine",
    a: ["wenckebach", "mobitz 1"],
  },
  {
    id: "MED-pheochromocytoma",
    t: "Pheochromocytoma",
    s: "Medicine",
    a: ["pheo"],
  },
  {
    id: "PAT-nephrotic",
    t: "Nephrotic syndrome",
    s: "Pathology",
    a: ["minimal change disease"],
  },
  {
    id: "PHA-beta-blockers",
    t: "Beta-blockers in asthma",
    s: "Pharmacology",
    a: ["propranolol asthma"],
  },
  { id: "MED-dka", t: "Diabetic ketoacidosis", s: "Medicine", a: ["dka"] },
];

describe("stripHtmlAndMarkup", () => {
  it("removes script/style tags, HTML elements, Anki sound tags, and decodes entities", () => {
    const raw =
      '<div><b>Pheochromocytoma</b> &amp; <i>MEN 2A</i><script>alert("xss")</script><style>.x{color:red}</style>[sound:audio.mp3] &lt;10%&gt;</div>';
    const clean = stripHtmlAndMarkup(raw);
    assert.equal(clean, "Pheochromocytoma & MEN 2A <10%>");
    assert.doesNotMatch(clean, /<script|alert|sound:/i);
  });
});

describe("parseGtBulkInput", () => {
  it("parses multi-line pasted topics with numbering, bullets, and Q-prefixes", () => {
    const input = [
      "1. Wenckebach block",
      "- Pheochromocytoma",
      "Q42: Nephrotic syndrome",
      "• Diabetic ketoacidosis",
    ].join("\n");

    const res = parseGtBulkInput(input, "auto");
    assert.equal(res.ok, true);
    assert.equal(res.format, "lines");
    assert.equal(res.rows.length, 4);
    assert.equal(res.rows[0].rawText, "Wenckebach block");
    assert.equal(res.rows[1].rawText, "Pheochromocytoma");
    assert.equal(res.rows[2].rawText, "Nephrotic syndrome");
    assert.equal(res.rows[2].questionNo, "42");
    assert.equal(res.rows[3].rawText, "Diabetic ketoacidosis");
  });

  it("parses CSV with headers, quoted commas, optional question no., subject, and disputed key", () => {
    const csv = [
      "Question No,Topic,Subject,Key Disputed",
      '14,"Mobitz type I, Wenckebach",Medicine,false',
      "88,Nephrotic syndrome,Pathology,true",
      "105,Rare eponym not in bank,OBGYN,yes",
    ].join("\r\n");

    const res = parseGtBulkInput(csv, "csv");
    assert.equal(res.ok, true);
    assert.equal(res.format, "csv");
    assert.equal(res.rows.length, 3);
    assert.equal(res.rows[0].rawText, "Mobitz type I, Wenckebach");
    assert.equal(res.rows[0].questionNo, "14");
    assert.equal(res.rows[0].subjectHint, "Medicine");
    assert.equal(res.rows[0].keyDisputed, false);

    assert.equal(res.rows[1].questionNo, "88");
    assert.equal(res.rows[1].keyDisputed, true);

    assert.equal(res.rows[2].subjectHint, "OBGYN");
    assert.equal(res.rows[2].keyDisputed, true);
  });

  it("rejects malformed CSV with unclosed quotes and provides recovery guidance", () => {
    const badCsv = 'Topic,Subject\n"Unclosed quote,Medicine';
    const res = parseGtBulkInput(badCsv, "csv");
    assert.equal(res.ok, false);
    assert.match(res.error, /unclosed/i);
    assert.ok(res.recovery.length > 10);
  });

  it("enforces row cap and marks truncated when input exceeds limit", () => {
    const lines = Array.from(
      { length: MAX_IMPORT_ROWS + 15 },
      (_, i) => `Topic ${i + 1}`,
    ).join("\n");
    const res = parseGtBulkInput(lines, "lines", MAX_IMPORT_ROWS);
    assert.equal(res.ok, true);
    assert.equal(res.rows.length, MAX_IMPORT_ROWS);
    assert.equal(res.totalFound, MAX_IMPORT_ROWS + 15);
    assert.equal(res.truncated, true);
  });
});

describe("parseAnkiTsv", () => {
  it("parses Anki directives, strips HTML, and extracts hierarchical subject tags", () => {
    const tsv = [
      "#separator:tab",
      "#html:true",
      "#tags column:3",
      "<b>Pheochromocytoma</b>\t<div>Alpha before beta blockade</div>\trecall subject::medicine status::open_trap",
      "Nephrotic syndrome\tPodocyte effacement\trecall subject::pathology",
    ].join("\n");

    const res = parseAnkiTsv(tsv);
    assert.equal(res.ok, true);
    assert.equal(res.format, "tsv");
    assert.equal(res.rows.length, 2);
    assert.equal(res.rows[0].rawText, "Pheochromocytoma");
    assert.equal(res.rows[0].backText, "Alpha before beta blockade");
    assert.deepEqual(res.rows[0].tags, [
      "recall",
      "subject::medicine",
      "status::open_trap",
    ]);
  });

  it("returns an actionable error for comment-only or empty TSV", () => {
    const res = parseAnkiTsv("#separator:tab\n#html:false\n");
    assert.equal(res.ok, false);
    assert.match(res.error, /no anki cards/i);
    assert.ok(res.recovery.includes(".apkg"));
  });
});

describe("matchImportRows & supplementUnmatchedWithReleased", () => {
  it("assigns confidence thresholds (high, low/typo, unmatched) and resolves subject hints", () => {
    const parsed = parseGtBulkInput(
      [
        "Topic,Subject",
        "Pheochromocytoma,Medicine", // exact -> high
        "pheochromocytmoa,Medicine", // typo -> low
        "Completely unknown zebra syndrome,obgyn", // unmatched -> prefill OBGYN
      ].join("\n"),
      "csv",
    );
    assert.equal(parsed.ok, true);

    const matched = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {
      namespace: "gt-1",
    });
    assert.equal(matched[0].confidence, "high");
    assert.equal(matched[0].conceptId, "MED-pheochromocytoma");
    assert.equal(matched[0].selected, true);

    assert.equal(matched[1].confidence, "low");
    assert.equal(matched[1].conceptId, "MED-pheochromocytoma");

    assert.equal(matched[2].confidence, "unmatched");
    assert.equal(matched[2].conceptId, null);
    assert.equal(matched[2].notListedSubject, "Obstetrics & Gynaecology");
    assert.equal(
      matchSubjectHint("obgyn", SUBJECTS),
      "Obstetrics & Gynaecology",
    );
  });

  it("supplements unmatched rows using /api/released-concept-labels batch fetcher", async () => {
    const parsed = parseGtBulkInput("Whipple triad", "lines");
    assert.equal(parsed.ok, true);
    const initial = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {
      namespace: "gt-2",
    });
    assert.equal(initial[0].confidence, "unmatched");

    const supplemented = await supplementUnmatchedWithReleased(
      initial,
      async (queries) =>
        queries.map((q) =>
          q === "Whipple triad"
            ? [
                {
                  id: "SUR-insulinoma",
                  t: "Insulinoma (Whipple triad)",
                  s: "Surgery",
                  a: [],
                },
              ]
            : [],
        ),
    );

    assert.equal(supplemented[0].conceptId, "SUR-insulinoma");
    assert.equal(supplemented[0].source, "released");
    assert.equal(supplemented[0].confidence, "medium");
    assert.equal(supplemented[0].selected, true);
  });

  it("issues 1 batch fetch for a 60-row supplementUnmatchedWithReleased call", async () => {
    const lines = Array.from(
      { length: MAX_IMPORT_ROWS },
      (_, i) => `Unmatched topic ${i + 1}`,
    ).join("\n");
    const parsed = parseGtBulkInput(lines, "lines", MAX_IMPORT_ROWS);
    assert.equal(parsed.ok, true);
    const initial = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {
      namespace: "gt-60",
    });
    assert.equal(initial.length, 60);
    assert.ok(initial.every((r) => r.confidence === "unmatched"));

    let fetchCalls = 0;
    let receivedLength = 0;
    const supplemented = await supplementUnmatchedWithReleased(
      initial,
      async (queries) => {
        fetchCalls++;
        receivedLength = queries.length;
        return queries.map((q, i) => [
          { id: `MED-rel-${i + 1}`, t: `Released ${q}`, s: "Medicine", a: [] },
        ]);
      },
    );

    assert.equal(fetchCalls, 1);
    assert.equal(receivedLength, 60);
    assert.equal(supplemented.length, 60);
    assert.ok(
      supplemented.every(
        (r, i) => r.conceptId === `MED-rel-${i + 1}` && r.source === "released",
      ),
    );
  });

  it("extracts embedded concepts from multi-word Anki question fronts", () => {
    const parsed = parseAnkiTsv(
      "What drug class must be given before beta-blockers in Pheochromocytoma?\tAlpha blockers\trecall subject::medicine",
    );
    assert.equal(parsed.ok, true);
    const matched = matchImportRows(parsed.rows, TEST_INDEX, SUBJECTS, {
      namespace: "anki-1",
    });
    assert.equal(matched[0].conceptId, "MED-pheochromocytoma");
    assert.equal(matched[0].confidence, "medium");
    assert.equal(matched[0].topScore, 65);
    assert.equal(matched[0].selected, true);
  });

  it("matches embedded aliases at score 55 and gives title matches (65) precedence over alias matches", () => {
    const aliasOnly = parseAnkiTsv(
      "A 6-year-old with periorbital edema most likely has minimal change disease on biopsy\tSteroids\trecall",
    );
    assert.equal(aliasOnly.ok, true);
    const aliasMatched = matchImportRows(aliasOnly.rows, TEST_INDEX, SUBJECTS, {
      namespace: "anki-alias",
    });
    assert.equal(aliasMatched[0].conceptId, "PAT-nephrotic");
    assert.equal(aliasMatched[0].confidence, "medium");
    assert.equal(aliasMatched[0].topScore, 55);

    const bothPresent = parseAnkiTsv(
      "Which finding distinguishes Nephrotic syndrome from minimal change disease and pheo?\tBiopsy\trecall",
    );
    assert.equal(bothPresent.ok, true);
    const bothMatched = matchImportRows(
      bothPresent.rows,
      TEST_INDEX,
      SUBJECTS,
      { namespace: "anki-both" },
    );
    assert.equal(bothMatched[0].conceptId, "PAT-nephrotic");
    assert.equal(bothMatched[0].topScore, 65);
    assert.deepEqual(
      bothMatched[0].candidates.map((c) => c.id),
      ["PAT-nephrotic", "MED-pheochromocytoma"],
    );
  });

  it("ignores embedded phrases shorter than 4 chars and guards empty index, short text, and non-positive limits", () => {
    const shortIndex = [
      { id: "MED-dka", t: "DKA", s: "Medicine", a: ["hhnk", "dm"] },
      { id: "MED-copd", t: "COPD", s: "Medicine", a: ["cop"] },
    ];
    const parsed = parseAnkiTsv(
      [
        "Patient presents with severe DKA and uncontrolled DM in emergency\tInsulin\trecall",
        "Patient presents with severe HHNK crisis in emergency\tFluids\trecall",
        "abc\tShort stem\trecall",
      ].join("\n"),
    );
    assert.equal(parsed.ok, true);

    const matched = matchImportRows(parsed.rows, shortIndex, SUBJECTS, {
      namespace: "anki-short",
    });
    assert.equal(matched[0].confidence, "unmatched");
    assert.equal(matched[0].conceptId, null);
    assert.equal(matched[1].conceptId, "MED-dka");
    assert.equal(matched[1].topScore, 55);
    assert.equal(matched[2].confidence, "unmatched");

    assert.equal(
      matchImportRows(parsed.rows, [], SUBJECTS, { namespace: "empty-idx" })[1]
        .conceptId,
      null,
    );
    assert.equal(
      matchImportRows(parsed.rows, shortIndex, SUBJECTS, {
        namespace: "zero-limit",
        candidateLimit: 0,
      })[1].conceptId,
      null,
    );
  });

  it("normalizes diacritics and subscripts in embedded concept matching", () => {
    const specialIndex = [
      {
        id: "DER-cafe",
        t: "Café-au-lait macules",
        s: "Dermatology",
        a: ["neurofibromatosis"],
      },
      {
        id: "PHY-bicarb",
        t: "HCO₃⁻ reabsorption",
        s: "Physiology",
        a: ["hco₃⁻ buffer"],
      },
    ];
    const parsed = parseAnkiTsv(
      [
        "Multiple cafe au lait macules on trunk suggest which phakomatosis?\tNF1\trecall",
        "Where does proximal tubule HCO3 reabsorption primarily occur?\tPCT\trecall",
        "Which system uses the hco3 buffer during metabolic acidosis?\tRenal\trecall",
      ].join("\n"),
    );
    assert.equal(parsed.ok, true);

    const matched = matchImportRows(parsed.rows, specialIndex, SUBJECTS, {
      namespace: "anki-norm",
    });
    assert.equal(matched[0].conceptId, "DER-cafe");
    assert.equal(matched[0].topScore, 65);
    assert.equal(matched[1].conceptId, "PHY-bicarb");
    assert.equal(matched[1].topScore, 65);
    assert.equal(matched[2].conceptId, "PHY-bicarb");
    assert.equal(matched[2].topScore, 55);
  });

  it("breaks embedded score ties by longer title and prefers matching subjectHint", () => {
    const tieIndex = [
      { id: "MED-shock", t: "Shock", s: "Medicine", a: [] },
      { id: "SUR-septic-shock", t: "Septic shock", s: "Surgery", a: [] },
    ];
    const noHint = parseGtBulkInput(
      "Management of refractory Septic shock in ICU patients",
      "lines",
    );
    assert.equal(noHint.ok, true);
    const byLength = matchImportRows(noHint.rows, tieIndex, SUBJECTS, {
      namespace: "tie-len",
    });
    assert.deepEqual(
      byLength[0].candidates.map((c) => c.id),
      ["SUR-septic-shock", "MED-shock"],
    );
    assert.equal(byLength[0].topScore, 65);

    const withHint = parseGtBulkInput(
      "Topic,Subject\nManagement of refractory Septic shock in ICU patients,Medicine",
      "csv",
    );
    assert.equal(withHint.ok, true);
    const bySubject = matchImportRows(withHint.rows, tieIndex, SUBJECTS, {
      namespace: "tie-subj",
    });
    assert.deepEqual(
      bySubject[0].candidates.map((c) => c.id),
      ["MED-shock", "SUR-septic-shock"],
    );
  });

  it("reuses cached embedded phrases across 60 unmatched rows on the full catalog", async () => {
    const { entries: catalog } = await buildCatalog("check");
    assert.deepEqual(getEmbeddedConceptPhrases([]), []);
    const first = getEmbeddedConceptPhrases(catalog);
    const second = getEmbeddedConceptPhrases(catalog);
    assert.equal(
      first,
      second,
      "embedded phrases should be cached per catalog array reference",
    );
    assert.notEqual(
      first,
      getEmbeddedConceptPhrases([...catalog]),
      "copied arrays build their own WeakMap entry",
    );

    const rows = Array.from({ length: MAX_IMPORT_ROWS }, (_, i) => ({
      rowIndex: i,
      rawText: `Unmatched clinical vignette stem number ${i + 1} with xylophone zebra syndrome`,
      questionNo: String(i + 1),
      subjectHint: null,
      keyDisputed: false,
      tags: [],
    }));

    // Warm-up to avoid JIT startup noise, then take best of 3 runs.
    const warm = matchImportRows(rows, catalog, SUBJECTS, {
      namespace: "bench-warm",
    });
    assert.equal(warm.length, MAX_IMPORT_ROWS);
    assert.ok(warm.every((r) => r.confidence === "unmatched"));

    if (process.env.RECALL_BENCH === "1") {
      let bestMs = Infinity;
      for (let run = 0; run < 3; run++) {
        const t0 = performance.now();
        matchImportRows(rows, catalog, SUBJECTS, { namespace: `bench-${run}` });
        bestMs = Math.min(bestMs, performance.now() - t0);
      }
      assert.ok(
        bestMs < 1000,
        `60 unmatched rows took ${bestMs.toFixed(1)} ms (baseline was 1555.19 ms)`,
      );
    }
  });
});

describe("deterministicRequestKey & submitBatchEntries", () => {
  const UUID_RE = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

  it("generates valid, stable UUIDs for identical inputs and distinct UUIDs for different rows", () => {
    const k1 = deterministicRequestKey("gt-abc", "0:Wenckebach::0");
    const k2 = deterministicRequestKey("gt-abc", "0:Wenckebach::0");
    const k3 = deterministicRequestKey("gt-abc", "1:Wenckebach::0");

    assert.match(k1, UUID_RE);
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });

  it("handles partial failure and idempotent retry with identical requestKeys", async () => {
    const seenKeys = new Map();
    let failOnce = true;

    const addEntriesBatchMock = async ({ entries }) => ({
      ok: true,
      data: entries.map((entry) => {
        if (seenKeys.has(entry.requestKey)) {
          return {
            id: entry.id,
            requestKey: entry.requestKey,
            ok: true,
            serverId: seenKeys.get(entry.requestKey),
            error: null,
          };
        }
        if (entry.conceptId === "PAT-nephrotic" && failOnce) {
          failOnce = false;
          return {
            id: entry.id,
            requestKey: entry.requestKey,
            ok: false,
            serverId: null,
            error: "Temporary network error",
          };
        }
        const id = `srv-${seenKeys.size + 1}`;
        seenKeys.set(entry.requestKey, id);
        return {
          id: entry.id,
          requestKey: entry.requestKey,
          ok: true,
          serverId: id,
          error: null,
        };
      }),
    });

    const items = [
      {
        id: "row-1",
        requestKey: deterministicRequestKey("gt-1", "row-1"),
        gtId: "00000000-0000-4000-8000-0000000000aa",
        conceptId: "MED-pheochromocytoma",
        notListedSubject: null,
        questionNo: "12",
        keyDisputed: false,
      },
      {
        id: "row-2",
        requestKey: deterministicRequestKey("gt-1", "row-2"),
        gtId: "00000000-0000-4000-8000-0000000000aa",
        conceptId: "PAT-nephrotic",
        notListedSubject: null,
        questionNo: "18",
        keyDisputed: false,
      },
    ];

    const firstRun = await submitBatchEntries(items, addEntriesBatchMock);
    assert.equal(firstRun[0].ok, true);
    assert.equal(firstRun[1].ok, false);
    assert.equal(seenKeys.size, 1);

    // Retry only failed item using its exact same requestKey
    const failedItems = items.filter((_, i) => !firstRun[i].ok);
    const retryRun = await submitBatchEntries(failedItems, addEntriesBatchMock);
    assert.equal(retryRun.length, 1);
    assert.equal(retryRun[0].ok, true);
    assert.equal(retryRun[0].requestKey, items[1].requestKey);
    assert.equal(seenKeys.size, 2);

    // Re-submitting already saved item returns same serverId without creating a 3rd entry
    const dupRun = await submitBatchEntries([items[0]], addEntriesBatchMock);
    assert.equal(dupRun[0].ok, true);
    assert.equal(dupRun[0].serverId, firstRun[0].serverId);
    assert.equal(seenKeys.size, 2);
  });

  it("issues 1 batch action for a 60-row submitBatchEntries call and invokes onRowSettled for every row", async () => {
    const gtId = "00000000-0000-4000-8000-0000000000bb";
    const items = Array.from({ length: MAX_IMPORT_ROWS }, (_, i) => ({
      id: `row-${i + 1}`,
      requestKey: deterministicRequestKey("gt-60", `row-${i + 1}`),
      gtId,
      conceptId: "MED-pheochromocytoma",
      notListedSubject: null,
      questionNo: String(i + 1),
      keyDisputed: false,
    }));

    let actionCalls = 0;
    let receivedEntries = 0;
    const settledIds = [];
    const results = await submitBatchEntries(
      items,
      async ({ entries }) => {
        actionCalls++;
        receivedEntries = entries.length;
        return {
          ok: true,
          data: entries.map((e, i) => ({
            id: e.id,
            requestKey: e.requestKey,
            ok: true,
            serverId: `srv-${i + 1}`,
            error: null,
          })),
        };
      },
      { onRowSettled: (r) => settledIds.push(r.id) },
    );

    assert.equal(actionCalls, 1);
    assert.equal(receivedEntries, 60);
    assert.equal(results.length, 60);
    assert.ok(results.every((r) => r.ok));
    assert.deepEqual(
      settledIds,
      items.map((item) => item.id),
    );
  });
});
