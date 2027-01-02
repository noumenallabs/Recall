import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {buildCatalog, projectCatalog} from '../scripts/build-concept-index.mjs';

// Node 22 strips TypeScript types when importing a .ts module directly.
const {searchConcepts, searchConceptsWithScores, normalise} = await import('../lib/concept-search.ts');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {entries: index} = await buildCatalog('check');
const ids = (results) => results.map((c) => c.id);

test('public catalog equals the approved name-only projection, not the draft corpus', async () => {
  const policy = JSON.parse(await readFile(path.join(root, 'data/content/normalized/policy/public-concept-labels.json'), 'utf8'));
  const bank = JSON.parse(await readFile(path.join(root, 'data/content/normalized/concepts.json'), 'utf8'));
  assert.deepEqual(index.map(c => c.id).sort(), [...policy.ids].sort());
  for (const c of index) assert.deepEqual(Object.keys(c).sort(), ['a', 'id', 's', 't']);
  const example = bank.find(c => !policy.ids.includes(c.conceptId));
  assert.ok(example, 'the policy deliberately does not publish the whole bank');
  assert.ok(!index.some(c => c.id === example.conceptId));
  const first = bank.find(c => c.conceptId === index[0].id);
  assert.notEqual(projectCatalog([{...first,title:'Changed title.'}, ...bank.filter(c => c !== first)], policy).hash, policy.sha256);
  assert.throws(() => projectCatalog([...bank, first], policy), /duplicate/);
  assert.throws(() => projectCatalog(bank, {...policy,ids:[...policy.ids,first.conceptId]}), /duplicate/);
});

test('"wenck" finds the Wenckebach concept', () => {
  const results = ids(searchConcepts(index, 'wenck'));
  assert.ok(results.includes('MED-wenckebach'), `got ${results.join(', ')}`);
  assert.equal(results[0], 'MED-wenckebach', 'alias "wenckebach" is an exact match and should rank first');
});

test('abbreviation aliases find their concepts', () => {
  assert.equal(ids(searchConcepts(index, 'pheo'))[0], 'MED-pheochromocytoma');
  assert.equal(ids(searchConcepts(index, 'dka'))[0], 'MED-dka');
  assert.equal(ids(searchConcepts(index, 'n2o'))[0], 'ANE-inhalational-agents');
});

test('subscript and plain digits give the same results', () => {
  assert.deepEqual(ids(searchConcepts(index, 'hco₃')), ids(searchConcepts(index, 'hco3')));
  assert.ok(ids(searchConcepts(index, 'hco3')).length > 0);
  assert.equal(normalise('HCO₃⁻'), 'hco3');
});

test('a one-letter typo still finds the concept', () => {
  assert.ok(ids(searchConcepts(index, 'pheochromocytma')).includes('MED-pheochromocytoma'));
});

test('a single character returns nothing', () => {
  assert.deepEqual(searchConcepts(index, 'x'), []);
  assert.deepEqual(searchConcepts(index, ' '), []);
});

test('multi-word queries require every word to match', () => {
  assert.equal(ids(searchConcepts(index, 'mill wheel'))[0], 'ANE-air-embolism');
  assert.deepEqual(searchConcepts(index, 'mill zzzzqq'), []);
});

test('normalise strips diacritics, punctuation and case', () => {
  assert.equal(normalise('  Café-Au   LAIT! '), 'cafe au lait');
});

test('multi-word early exit returns empty when any token leaves zero surviving concepts', () => {
  assert.deepEqual(searchConceptsWithScores(index, 'zzzzqq cardiac'), []);
  assert.deepEqual(searchConceptsWithScores(index, 'cardiac zzzzqq'), []);
  assert.deepEqual(searchConceptsWithScores(index, 'cardiac zzzzqq arrest'), []);
  assert.deepEqual(searchConceptsWithScores([], 'cardiac arrest'), []);
});

test('symmetric typo matching covers insertions, deletions, substitutions, and adjacent transpositions', () => {
  const mini = [
    {id: 'T-sepsis', t: 'Sepsis', s: 'MED', a: []},
    {id: 'T-pheo', t: 'Pheochromocytoma', s: 'MED', a: []},
    {id: 'T-arrest', t: 'Cardiac arrest', s: 'MED', a: []},
  ];

  // k = 1 (token lengths 4..6): insertion, deletion, substitution, adjacent transposition
  for (const typo of ['sepsiss', 'spsis', 'sepsiz', 'sespis']) {
    const res = searchConceptsWithScores(mini, typo, 8);
    assert.deepEqual(res.map((m) => [m.entry.id, m.score]), [['T-sepsis', 25]], `expected k=1 match for "${typo}"`);
  }
  assert.deepEqual(searchConceptsWithScores(mini, 'sxpziz', 8), [], 'more than 1 edit on a 6-char token should not match');

  // k = 2 (token length >= 7): 2 deletions, 2 insertions, 2 substitutions, adjacent transposition + deletion
  for (const typo of ['pheochromocytma', 'pheochrmocytma', 'pheochromocytomaa', 'pheochrumocytuma', 'pheochromocytoam']) {
    const res = searchConceptsWithScores(mini, typo, 8);
    assert.deepEqual(res.map((m) => [m.entry.id, m.score]), [['T-pheo', 25]], `expected k=2 match for "${typo}"`);
  }

  // Multi-word active-entry typo scoping: second token matches surviving entry via typo only
  const multiTypo = searchConceptsWithScores(mini, 'cardiac arrets', 8);
  assert.deepEqual(multiTypo.map((m) => [m.entry.id, m.score]), [['T-arrest', 25]]);
});

test('optimized search matches unpruned reference scoring across NEET-PG, typo, and multi-word queries', () => {
  // Straightforward unpruned reference implementation (no bitmasks, no length buckets, no active scoping).
  const osaDistance = (a, b) => {
    const n = a.length;
    const m = b.length;
    const d = Array.from({length: n + 1}, () => new Int32Array(m + 1));
    for (let i = 0; i <= n; i++) d[i][0] = i;
    for (let j = 0; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          v = Math.min(v, d[i - 2][j - 2] + 1);
        }
        d[i][j] = v;
      }
    }
    return d[n][m];
  };

  const prepared = index.map((entry) => {
    const fields = [normalise(entry.t)];
    for (const alias of entry.a) {
      const n = normalise(alias);
      if (n) fields.push(n);
    }
    const words = fields.map((f) => (f ? f.split(' ') : []));
    return {entry, fields, words};
  });

  const referenceSearch = (query, limit = 8) => {
    const phrase = normalise(query);
    if (phrase.length < 2 || limit <= 0) return [];
    const tokens = phrase.split(' ');
    const matches = [];
    for (const p of prepared) {
      let minScore = 255;
      for (const token of tokens) {
        let best = 0;
        for (let f = 0; f < p.fields.length; f++) {
          const field = p.fields[f];
          let s = 0;
          if (field === token) s = 100;
          else if (field.startsWith(token)) s = 80;
          else if (p.words[f].some((w) => w.startsWith(token))) s = 60;
          else if (field.includes(token)) s = 40;
          if (s > best) best = s;
        }
        if (best === 0 && token.length >= 4) {
          const k = token.length >= 7 ? 2 : 1;
          outer: for (const ws of p.words) {
            for (const w of ws) {
              if (Math.abs(w.length - token.length) <= k && osaDistance(token, w) <= k) {
                best = 25;
                break outer;
              }
            }
          }
        }
        if (best < minScore) minScore = best;
      }
      if (minScore === 0) continue;
      if (tokens.length > 1) {
        let boost = 0;
        for (const field of p.fields) {
          if (field === phrase) {
            boost = 100;
            break;
          }
          if (field.startsWith(phrase)) boost = Math.max(boost, 80);
        }
        if (boost > minScore) minScore = boost;
      }
      matches.push({entry: p.entry, score: minScore});
    }
    matches.sort((x, y) => {
      if (x.score !== y.score) return y.score - x.score;
      if (x.entry.t.length !== y.entry.t.length) return x.entry.t.length - y.entry.t.length;
      if (x.entry.t !== y.entry.t) return x.entry.t < y.entry.t ? -1 : 1;
      return x.entry.id < y.entry.id ? -1 : x.entry.id > y.entry.id ? 1 : 0;
    });
    return matches.slice(0, limit).map((m) => ({id: m.entry.id, score: m.score}));
  };

  const parityQueries = [
    'wenck',
    'pheo',
    'hco3',
    'hco₃',
    'cardiac arrest',
    'cardiac arrets',
    'cadiac arest',
    'pheochromocytma',
    'pheochromocytoam',
    'pheochromocytomaa',
    'ana',
    'cpr',
    'left lat',
    'dka',
    'n2o',
    'mill wheel',
    'mill whele',
    'thoracic duct',
    'atrial fibrillation',
    'myocardial infarction',
    'hyperkalemia',
    'pneumothorax',
    'guillain barre',
    'nephrotic syndrome',
    'hypoglycemia',
    'sepssi',
    'ashtma',
    'storke',
    'diaphragm openings thoracic',
    'mill zzzzqq',
    'zzzzqq cardiac',
  ];

  for (const q of parityQueries) {
    const actual = searchConceptsWithScores(index, q, 20).map((m) => ({id: m.entry.id, score: m.score}));
    const expected = referenceSearch(q, 20);
    assert.deepEqual(actual, expected, `score/order mismatch for "${q}"`);
  }
});

test('1,000 searches retain the standalone 500 ms benchmark', {skip: process.env.RECALL_BENCH !== '1' && process.env.CONCEPT_SEARCH_BENCH !== '1'}, () => {
  const queries = ['wenck', 'pheo', 'hco3', 'cardiac arrest', 'pheochromocytma', 'ana', 'cpr', 'left lat', 'dka', 'x'];
  const run = () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) searchConcepts(index, queries[i % queries.length]);
    return performance.now() - start;
  };
  run(); // warm-up, so JIT compilation is not timed
  // Best of three: other test files run in parallel, and one busy slice should not fail the budget.
  const elapsed = Math.min(run(), run(), run());
  assert.ok(elapsed < 500, `took ${elapsed.toFixed(1)} ms`);
});
