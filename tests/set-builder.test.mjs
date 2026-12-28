import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const setBuilderSrc = readFileSync(new URL('../components/student/SetBuilder.tsx', import.meta.url), 'utf8');
const disclosureSrc = readFileSync(new URL('../components/student/SetBuilderDisclosure.tsx', import.meta.url), 'utf8');
const bankPageSrc = readFileSync(new URL('../app/(student)/bank/page.tsx', import.meta.url), 'utf8');
const bankHubSrc = readFileSync(new URL('../components/student/BankHub.tsx', import.meta.url), 'utf8');

const trapsSrc = readFileSync(new URL('../lib/traps.ts', import.meta.url), 'utf8');

test('SetBuilder seeds a filter-key cache from initialCounts and skips redundant mount fetch', () => {
  // BankPage computes default counts on SSR via bankBundle and threads them through BankHub and SetBuilderDisclosure as initialCounts.
  assert.match(bankPageSrc, /\bbankBundle\s*\(/);
  const bankBundleSrc = trapsSrc.match(/export async function bankBundle[\s\S]*?\n\}\n/)[0];
  assert.match(bankBundleSrc, /traps\.bank_pool_source_counts\(null::text\[\],\s*null,\s*'any'\)/);
  assert.match(bankPageSrc, /<BankHub[\s\S]*?poolCounts=\{poolCounts\}/);
  assert.match(bankHubSrc, /<SetBuilderDisclosure[\s\S]*?initialCounts=\{poolCounts\}/);
  assert.doesNotMatch(bankHubSrc, /from '\.\/SetBuilder'/);
  assert.match(disclosureSrc, /import\('\.\/SetBuilder'\)/);
  assert.match(disclosureSrc, /ssr:\s*false/);
  assert.match(disclosureSrc, /onPointerEnter=\{preloadSetBuilder\}/);
  assert.match(disclosureSrc, /onFocus=\{preloadSetBuilder\}/);
  assert.match(disclosureSrc, /<LazySetBuilder[\s\S]*?initialCounts=\{initialCounts\}/);

  // SetBuilder builds a canonical filter key from sorted selectedSubjects (or 'all') and difficulty.
  assert.match(setBuilderSrc, /const DEFAULT_FILTER_KEY = 'all\|any'/);
  assert.match(setBuilderSrc, /allSelected \? 'all' : \[\.\.\.selectedSubjects\]\.sort\(\)\.join\(','\)/);

  // Cache ref is seeded only when initialCounts is non-null (so null still fetches on hydration).
  assert.match(
    setBuilderSrc,
    /useRef<Map<string,\s*BankSourceCounts>>\(\s*new Map\(initialCounts \? \[\[DEFAULT_FILTER_KEY,\s*initialCounts\]\] : \[\]\)/,
  );

  // Cache hit applies cached counts, clears loadingCounts, and returns before calling bankSourceCountsAction.
  assert.match(
    setBuilderSrc,
    /const cached = countsCacheRef\.current\.get\(filterKey\);\s*if \(cached\) \{\s*setCounts\(cached\);\s*setLoadingCounts\(false\);\s*return;\s*\}/,
  );
});

test('SetBuilder resets loadingCounts when clearing subjects and syncs initialCounts on soft refresh', () => {
  // Empty-subjects branch clears loadingCounts so the CTA never stays stuck disabled.
  assert.match(
    setBuilderSrc,
    /if \(selectedSubjects\.length === 0\) \{\s*setCounts\(EMPTY_COUNTS\);\s*setLoadingCounts\(false\);\s*return;\s*\}/,
  );

  // Soft-refresh effect updates the 'all|any' cache entry and active counts when initialCounts changes.
  assert.match(
    setBuilderSrc,
    /countsCacheRef\.current\.set\(DEFAULT_FILTER_KEY,\s*initialCounts\);\s*if \(activeFilterKeyRef\.current === DEFAULT_FILTER_KEY\)/,
  );

  // Late response cancellation flag stays intact.
  assert.match(setBuilderSrc, /let alive = true;/);
  assert.match(setBuilderSrc, /if \(!alive\) return;/);
  assert.match(setBuilderSrc, /return \(\) => \{ alive = false; \};/);
});
