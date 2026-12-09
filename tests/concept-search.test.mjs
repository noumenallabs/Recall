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

// Performance guard. An absolute millisecond budget alone flaked on shared GitHub
// Actions runners (best-of-3 still hit 526-554 ms against 500 ms): those machines
// are ~2.5x slower than a dev machine and their speed varies with neighbours.
// So the budget is relative: the same 1,000 queries are also run through a naive
// linear scan (String#includes over every concept, no precomputation, nothing
// from lib/concept-search.ts) on the same machine, interleaved with the search
// runs so both see the same load, and the best search time is compared with the
// best scan time.
const SEARCH_QUERIES = ['wenck', 'pheo', 'hco3', 'cardiac arrest', 'pheochromocytma', 'ana', 'cpr', 'left lat', 'dka', 'x'];
// Measured ratio (Node 22, Dec 2026): 2.29-2.38 idle, 2.26-2.50 with the CPU
// oversubscribed 2x by busy loops, while absolute times doubled. 3.5 leaves ~1.4x
// headroom over the worst observed ratio, so slowdowns of about 1.5x or more fail.
// Checked with deliberate regressions: running every search twice gave 4.5 (and
// 419 ms, which the old 500 ms budget would have passed); dropping the substring
// pre-check in scoreToken gave 7.9. A 1.3x slowdown (ratio ~3.0) passes.
// If search gets genuinely faster or slower by design, re-measure and update.
const MAX_SEARCH_TO_SCAN_RATIO = 3.5;
// Absolute budget, checked only off CI (GitHub Actions sets CI=true): ~0.5 ms per
// keystroke search on a developer machine, where this runs at ~215 ms.
const LOCAL_BUDGET_MS = 500;

test('1,000 searches stay within budget relative to a naive scan on the same machine', () => {
  const timeSearch = () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) searchConcepts(index, SEARCH_QUERIES[i % SEARCH_QUERIES.length]);
    return performance.now() - start;
  };
  const haystacks = index.map((c) => [c.t, ...c.a].join(' ').toLowerCase());
  let sink = 0;
  const timeScan = () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      const q = SEARCH_QUERIES[i % SEARCH_QUERIES.length];
      for (let j = 0; j < haystacks.length; j++) if (haystacks[j].includes(q)) sink++;
    }
    return performance.now() - start;
  };
  timeSearch(); // warm-up, so JIT compilation is not timed
  timeScan();
  // Best of five, interleaved: other test files run in parallel, and the minimum of
  // each is the run least disturbed by them.
  let search = Infinity;
  let scan = Infinity;
  for (let r = 0; r < 5; r++) {
    search = Math.min(search, timeSearch());
    scan = Math.min(scan, timeScan());
  }
  assert.ok(sink > 0);
  const ratio = search / scan;
  const detail = `search ${search.toFixed(1)} ms, naive scan ${scan.toFixed(1)} ms, ratio ${ratio.toFixed(2)}`;
  assert.ok(ratio < MAX_SEARCH_TO_SCAN_RATIO, `search is too slow relative to the naive scan (max ${MAX_SEARCH_TO_SCAN_RATIO}): ${detail}`);
  if (!process.env.CI) assert.ok(search < LOCAL_BUDGET_MS, `took over ${LOCAL_BUDGET_MS} ms: ${detail}`);
});
