import {PGlite} from '@electric-sql/pglite';
import {mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';
import {inflateRaw} from 'node:zlib';
import assert from 'node:assert/strict';
import {describe, it, test} from 'node:test';

const inflateRawAsync = promisify(inflateRaw);

const {
  MAX_DECK_NAME_LENGTH,
  MAX_FLASHCARD_BACK_LENGTH,
  MAX_FLASHCARD_FRONT_LENGTH,
  formatApkgFilename,
  formatFlashcardInterval,
  getClozeOrdinals,
  hasValidCloze,
  nextClozeNumber,
  parseClozeSegments,
  previewFlashcardIntervalDays,
  sanitizeDeckName,
  sanitizeFlashcardText,
  validateDeckName,
  validateFlashcardFields,
  wrapSelectionAsCloze,
} = await import('../lib/flashcards.ts');

const {buildApkgBuffer} = await import('../lib/anki-apkg.ts');

const DENIED = {code: '42501'};
const INVALID = {code: '22023'};
const UNIQUE = {code: '23505'};

const CONCEPTS = [
  {conceptId: 'MED-fc-1', subject: 'Medicine', title: 'Hyperkalemia ECG', aliases: []},
  {conceptId: 'PHR-fc-2', subject: 'Pharmacology', title: 'Loop Diuretics', aliases: []},
];

const mkQ = (itemId, conceptId) => ({
  kind: 'question',
  tier: 'C',
  body: {
    itemId,
    conceptId,
    title: `Q ${itemId}`,
    stem: `Clinical vignette for ${itemId}. Which finding is earliest?`,
    options: [0, 1, 2, 3].map((i) => ({text: `Option ${i} for ${itemId}`, rationale: `Rationale ${i}`})),
    answerIndex: 1,
    anchors: [],
  },
});

const ENTRIES = [
  ...CONCEPTS.map((c) => ({
    kind: 'note',
    tier: 'C',
    body: {itemId: `N-${c.conceptId}`, conceptId: c.conceptId, title: c.title, core: 'Core.', trap: 'Trap.', anchors: []},
  })),
  mkQ('MED-fc-1-q1', 'MED-fc-1'),
  mkQ('PHR-fc-2-q1', 'PHR-fc-2'),
];

async function extractCollectionSqlite(apkg) {
  const method = apkg.readUInt16LE(8);
  const compSize = apkg.readUInt32LE(18);
  const nameLen = apkg.readUInt16LE(26);
  const extraLen = apkg.readUInt16LE(28);
  const name = apkg.subarray(30, 30 + nameLen).toString('utf8');
  assert.equal(name, 'collection.anki2');
  const raw = apkg.subarray(30 + nameLen + extraLen, 30 + nameLen + extraLen + compSize);
  return method === 8 ? await inflateRawAsync(raw) : raw;
}

describe('lib/flashcards unit utilities', () => {
  it('sanitizes control characters and strips HTML/script tags while preserving cloze braces', () => {
    const raw = '  <script>alert(1)</script>Tall peaked {{c1::T waves}} in <img src=x onerror=alert(1)>hyperkalemia\u0000  ';
    const cleaned = sanitizeFlashcardText(raw);
    assert.ok(!cleaned.includes('<script>'));
    assert.ok(!cleaned.includes('<img'));
    assert.ok(cleaned.includes('{{c1::T waves}}'));
    assert.equal(sanitizeDeckName('  <b>Medicine</b>   High-Yield  '), 'Medicine High-Yield');
  });

  it('validates deck names and Basic / Cloze card fields with length caps', () => {
    assert.equal(validateDeckName('').ok, false);
    assert.equal(validateDeckName('x'.repeat(MAX_DECK_NAME_LENGTH + 1)).ok, false);
    assert.deepEqual(validateDeckName('  Medicine  '), {ok: true, name: 'Medicine'});

    // Basic requires non-empty front and back
    assert.equal(validateFlashcardFields('basic', '', 'Back').ok, false);
    assert.equal(validateFlashcardFields('basic', 'Front', '').ok, false);
    assert.equal(validateFlashcardFields('basic', 'x'.repeat(MAX_FLASHCARD_FRONT_LENGTH + 1), 'Back').ok, false);
    assert.equal(validateFlashcardFields('basic', 'Front', 'x'.repeat(MAX_FLASHCARD_BACK_LENGTH + 1)).ok, false);
    assert.equal(validateFlashcardFields('basic', 'Front', 'Back').ok, true);

    // Cloze requires at least one {{cN::...}} deletion; back (extra note) is optional
    assert.equal(validateFlashcardFields('cloze', 'No cloze here', '').ok, false);
    assert.equal(validateFlashcardFields('cloze', 'Earliest sign is {{c1::peaked T waves}}.', '').ok, true);
  });

  it('wraps selection as next cloze ordinal and parses cloze segments', () => {
    const first = wrapSelectionAsCloze('Peaked T waves appear first', 0, 14);
    assert.equal(first.nextText, '{{c1::Peaked T waves}} appear first');
    assert.equal(nextClozeNumber(first.nextText), 2);
    assert.equal(hasValidCloze(first.nextText), true);

    const second = wrapSelectionAsCloze(first.nextText, first.nextText.indexOf('first'), first.nextText.length);
    assert.equal(second.nextText, '{{c1::Peaked T waves}} appear {{c2::first}}');
    assert.deepEqual(getClozeOrdinals(second.nextText), [1, 2]);

    const segs = parseClozeSegments('Use {{c1::alpha-blocker::drug class}} first');
    assert.deepEqual(segs, [
      {kind: 'text', text: 'Use '},
      {kind: 'cloze', index: 1, answer: 'alpha-blocker', hint: 'drug class'},
      {kind: 'text', text: ' first'},
    ]);
  });

  it('computes SM-2 interval previews for Again, Unsure, and Sure', () => {
    assert.equal(previewFlashcardIntervalDays(0, 0, 'again'), 1);
    assert.equal(previewFlashcardIntervalDays(0, 0, 'unsure'), 2);
    assert.equal(previewFlashcardIntervalDays(0, 0, 'sure'), 3);
    assert.equal(previewFlashcardIntervalDays(6, 2, 'sure'), 15);
    assert.equal(formatFlashcardInterval(1), '1d');
    assert.equal(formatFlashcardInterval(15), '15d');
    assert.equal(formatFlashcardInterval(30), '1mo');
    assert.equal(formatApkgFilename('Medicine & Pharmacology!'), 'medicine-pharmacology.apkg');
  });
});

test('flashcards SQL RPCs: decks, cards, SRS isolation, projections, export, and delete', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile('postgres/bootstrap-roles.sql', 'utf8'));
  for (const file of (await readdir('postgres/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`postgres/migrations/${file}`, 'utf8'));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = [], role = 'recall_web') =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const studentA = await newId('student');
  const studentB = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(CONCEPTS)]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['fc-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Reviewed']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const qRows = (await db.query("select item_id, version_id from traps.published where kind = 'question' order by item_id")).rows;
  assert.equal(qRows.length, 2);
  const [q1, q2] = qRows;

  let deckMedicineId;
  let cardClozeId;
  let cardBasicId;

  await t.test('enforces student role and custom deck CRUD with duplicate protection', async () => {
    await assert.rejects(call(rev1, 'traps.list_flashcard_decks()'), DENIED);
    await assert.rejects(call(rev1, 'traps.create_flashcard_deck($1)', ['Medicine']), DENIED);

    const created = await call(studentA, 'traps.create_flashcard_deck($1)', ['  Medicine  ']);
    assert.equal(created.name, 'Medicine');
    assert.equal(created.totalCards, 0);
    assert.equal(created.dueCards, 0);
    deckMedicineId = created.id;

    // Case-insensitive duplicate deck name rejected for same student
    await assert.rejects(call(studentA, 'traps.create_flashcard_deck($1)', ['medicine']), UNIQUE);

    // Another student can create a deck with the same name
    const bDeck = await call(studentB, 'traps.create_flashcard_deck($1)', ['Medicine']);
    assert.notEqual(bDeck.id, deckMedicineId);

    // Rename deck
    const renamed = await call(studentA, 'traps.rename_flashcard_deck($1::uuid, $2)', [deckMedicineId, 'Internal Medicine']);
    assert.equal(renamed.name, 'Internal Medicine');

    // Rename back to Medicine
    await call(studentA, 'traps.rename_flashcard_deck($1::uuid, $2)', [deckMedicineId, 'Medicine']);
  });

  await t.test('creates Basic and Cloze cards, strips HTML, auto-creates subject deck, and isolates students', async () => {
    // Cloze without valid {{c1::...}} rejected
    await assert.rejects(
      call(studentA, 'traps.create_flashcard($1::uuid, $2, $3, $4, $5, $6::uuid, $7, $8)', [
        deckMedicineId,
        null,
        'cloze',
        'No cloze syntax here',
        '',
        q1.item_id,
        'Medicine',
        'Hyperkalemia ECG',
      ]),
      INVALID,
    );

    // Create Cloze card linked to q1 with HTML injection attempt
    const clozeRes = await call(studentA, 'traps.create_flashcard($1::uuid, $2, $3, $4, $5, $6::uuid, $7, $8)', [
      deckMedicineId,
      null,
      'cloze',
      '<script>alert(1)</script>Earliest ECG sign is {{c1::peaked T waves}}.',
      '<b>Check serum K+</b>',
      q1.item_id,
      'Medicine',
      'Hyperkalemia ECG',
    ]);
    assert.equal(clozeRes.deck.id, deckMedicineId);
    assert.equal(clozeRes.card.cardType, 'cloze');
    assert.ok(!clozeRes.card.front.includes('<script>'));
    assert.ok(clozeRes.card.front.includes('{{c1::peaked T waves}}'));
    assert.equal(clozeRes.card.back, 'Check serum K+');
    assert.equal(clozeRes.card.sourceItemId, q1.item_id);
    cardClozeId = clozeRes.card.id;

    // Auto-create subject deck when deck_id is null
    const basicRes = await call(studentA, 'traps.create_flashcard($1::uuid, $2, $3, $4, $5, $6::uuid, $7, $8)', [
      null,
      null,
      'basic',
      'Mechanism of furosemide?',
      'Inhibits Na-K-2Cl cotransporter in thick ascending limb.',
      q2.item_id,
      'Pharmacology',
      'Loop Diuretics',
    ]);
    assert.equal(basicRes.deck.name, 'Pharmacology');
    assert.equal(basicRes.card.cardType, 'basic');
    cardBasicId = basicRes.card.id;

    // Student B cannot see or edit Student A's cards
    const bList = await call(studentB, 'traps.list_flashcards($1::uuid, $2, $3, $4, $5)', [null, null, false, 50, 0]);
    assert.equal(bList.cards.length, 0);
    await assert.rejects(
      call(studentB, 'traps.delete_flashcard($1::uuid)', [cardClozeId]),
      {code: '55000'},
    );

    // Search works
    const searchRes = await call(studentA, 'traps.list_flashcards($1::uuid, $2, $3, $4, $5)', [null, 'furosemide', false, 50, 0]);
    assert.equal(searchRes.cards.length, 1);
    assert.equal(searchRes.cards[0].id, cardBasicId);
  });

  await t.test('review_flashcard updates SRS schedule without touching traps.item_schedule or traps.attempts', async () => {
    const beforeAttempts = Number((await db.query('select count(*) as c from traps.attempts')).rows[0].c);
    const beforeSchedule = Number((await db.query('select count(*) as c from traps.item_schedule')).rows[0].c);

    // Rate 'again' -> interval 1 day, lapses 1, reps 0
    const rAgain = await call(studentA, 'traps.review_flashcard($1::uuid, $2)', [cardClozeId, 'again']);
    assert.equal(rAgain.intervalDays, 1);
    assert.equal(rAgain.lapses, 1);
    assert.equal(rAgain.reps, 0);

    // Rate 'sure' -> advances interval to 3 days (reps 1)
    const rSure = await call(studentA, 'traps.review_flashcard($1::uuid, $2)', [cardClozeId, 'sure']);
    assert.equal(rSure.intervalDays, 3);
    assert.equal(rSure.reps, 1);

    // Rate 'unsure' on basic card -> interval 2 days (reps 1)
    const rUnsure = await call(studentA, 'traps.review_flashcard($1::uuid, $2)', [cardBasicId, 'unsure']);
    assert.equal(rUnsure.intervalDays, 2);
    assert.equal(rUnsure.reps, 1);

    const afterAttempts = Number((await db.query('select count(*) as c from traps.attempts')).rows[0].c);
    const afterSchedule = Number((await db.query('select count(*) as c from traps.item_schedule')).rows[0].c);
    assert.equal(afterAttempts, beforeAttempts, 'flashcard review must never write traps.attempts');
    assert.equal(afterSchedule, beforeSchedule, 'flashcard review must never write traps.item_schedule');
  });

  await t.test('traps.answer projects flashcardCount for the linked question', async () => {
    const graded = await call(
      studentA,
      'traps.answer($1::uuid, $2::uuid, $3::int[], $4, $5, $6::uuid, $7::int, $8::uuid, $9, $10::uuid)',
      [q1.item_id, q1.version_id, [1], 'sure', 'daily', crypto.randomUUID(), 5000, null, null, null],
    );
    assert.equal(graded.flashcardCount, 1);
  });

  await t.test('export_my_data includes flashcards & decks, and delete_my_data removes them', async () => {
    const exported = await call(studentA, 'traps.export_my_data()');
    assert.ok(Array.isArray(exported.flashcardDecks));
    assert.ok(Array.isArray(exported.flashcards));
    assert.equal(exported.flashcardDecks.length, 2);
    assert.equal(exported.flashcards.length, 2);

    // Export deck RPC returns deck + cards
    const deckExport = await call(studentA, 'traps.flashcard_deck_export($1::uuid)', [deckMedicineId]);
    assert.equal(deckExport.deck.name, 'Medicine');
    assert.equal(deckExport.cards.length, 1);
    assert.equal(deckExport.cards[0].cardType, 'cloze');

    // Delete student A data wipes decks & cards
    await call(studentA, 'traps.delete_my_data()');
    const aDecksAfter = Number(
      (await db.query('select count(*) as c from traps.flashcard_decks where student_id = $1', [studentA])).rows[0].c,
    );
    const aCardsAfter = Number(
      (await db.query('select count(*) as c from traps.flashcards where student_id = $1', [studentA])).rows[0].c,
    );
    assert.equal(aDecksAfter, 0);
    assert.equal(aCardsAfter, 0);

    // Student B's deck remains untouched
    const bDecksAfter = Number(
      (await db.query('select count(*) as c from traps.flashcard_decks where student_id = $1', [studentB])).rows[0].c,
    );
    assert.equal(bDecksAfter, 1);
  });
});

describe('Anki .apkg custom deck export (Basic + Cloze)', () => {
  it('preserves Basic and Cloze note types, multi-ordinal cloze cards, deck name, and HTML escaping', async () => {
    const items = [
      {
        kind: 'flashcard',
        cardId: 'card-basic-1',
        cardType: 'basic',
        front: 'First-line drug for <script>bad()</script> hyperkalemia cardiac stabilization?',
        back: 'IV Calcium gluconate 10%',
        conceptId: 'card-basic-1',
        title: 'Hyperkalemia',
        subject: 'Medicine',
        timesLogged: 1,
        sureCorrect: 0,
        clearedAt: null,
      },
      {
        kind: 'flashcard',
        cardId: 'card-cloze-1',
        cardType: 'cloze',
        front: '{{c1::Furosemide}} inhibits {{c2::NKCC2}} in thick ascending limb.',
        back: 'Causes hypokalemic metabolic alkalosis',
        conceptId: 'card-cloze-1',
        title: 'Loop Diuretics',
        subject: 'Pharmacology',
        timesLogged: 1,
        sureCorrect: 0,
        clearedAt: null,
      },
    ];

    const apkg = await buildApkgBuffer(items, {deckName: 'High-Yield Medicine'});
    const sqliteBytes = await extractCollectionSqlite(apkg);
    const dir = await mkdtemp(join(tmpdir(), 'recall-fc-apkg-'));
    const dbPath = join(dir, 'collection.anki2');
    try {
      await writeFile(dbPath, sqliteBytes);
      const sq = new DatabaseSync(dbPath, {readOnly: true});
      try {
        const integrity = sq.prepare('PRAGMA integrity_check').get();
        assert.equal(integrity.integrity_check, 'ok');

        const col = sq.prepare('SELECT models, decks FROM col').get();
        const models = JSON.parse(col.models);
        const decks = JSON.parse(col.decks);

        const deckNames = Object.values(decks).map((d) => d.name);
        assert.ok(deckNames.includes('High-Yield Medicine'));

        const modelTypes = Object.values(models).map((m) => m.type).sort();
        assert.deepEqual(modelTypes, [0, 1], 'must define both Basic (type 0) and Cloze (type 1) models');

        const notes = sq.prepare('SELECT id, mid, flds, tags FROM notes ORDER BY id').all();
        assert.equal(notes.length, 2);

        // Basic note strips/sanitizes <script> tags so no executable HTML enters Anki
        assert.ok(!notes[0].flds.includes('<script>'));
        assert.ok(notes[0].flds.includes('hyperkalemia cardiac stabilization?'));
        assert.equal(models[String(notes[0].mid)].type, 0);

        // Cloze note uses Cloze model (type 1) and preserves {{c1::...}} / {{c2::...}}
        assert.equal(models[String(notes[1].mid)].type, 1);
        assert.ok(notes[1].flds.includes('{{c1::Furosemide}}'));
        assert.ok(notes[1].flds.includes('{{c2::NKCC2}}'));

        // Cards: 1 Basic card + 2 Cloze cards (ord 0 for c1, ord 1 for c2) = 3 total cards
        const cards = sq.prepare('SELECT nid, ord FROM cards ORDER BY nid, ord').all();
        assert.equal(cards.length, 3);
        const clozeOrds = cards.filter((c) => c.nid === notes[1].id).map((c) => c.ord);
        assert.deepEqual(clozeOrds, [0, 1]);
      } finally {
        sq.close();
      }
    } finally {
      await rm(dir, {recursive: true, force: true});
    }
  });
});
