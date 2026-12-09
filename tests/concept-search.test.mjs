import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

// Node 22 strips TypeScript types when importing a .ts module directly.
const {searchConcepts, normalise} = await import('../lib/concept-search.ts');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {concepts: index} = JSON.parse(await readFile(path.join(root, 'public/concept-index.json'), 'utf8'));
const ids = (results) => results.map((c) => c.id);

test('index holds the expected shape and is name-only', () => {
  assert.equal(index.length, 2297);
  for (const c of index.slice(0, 50)) {
    assert.deepEqual(Object.keys(c).sort(), ['a', 'id', 's', 't']);
  }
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

test('1,000 searches complete in under 500 ms', () => {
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
