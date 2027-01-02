import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SET_BUILDER_DEBOUNCE_MS, createSetBuilderLoader} from '../lib/set-builder-loader.ts';
import {createResilient} from '../lib/resilient-action.ts';
import {runVerifiedPipelinedBatch} from '../lib/session-pipeline.ts';

const setBuilderSrc = readFileSync(new URL('../components/student/SetBuilder.tsx', import.meta.url), 'utf8');
const disclosureSrc = readFileSync(new URL('../components/student/SetBuilderDisclosure.tsx', import.meta.url), 'utf8');
const bankPageSrc = readFileSync(new URL('../app/(student)/bank/page.tsx', import.meta.url), 'utf8');
const bankHubSrc = readFileSync(new URL('../components/student/BankHub.tsx', import.meta.url), 'utf8');
const actionsSrc = readFileSync(new URL('../components/student/actions.ts', import.meta.url), 'utf8');
const previewActionsSrc = readFileSync(new URL('../components/student/preview-actions.ts', import.meta.url), 'utf8');
const studentActionsSrc = readFileSync(new URL('../app/student-actions.ts', import.meta.url), 'utf8');

const trapsSrc = readFileSync(new URL('../lib/traps.ts', import.meta.url), 'utf8');

function createManualTimers() {
  let nextId = 1;
  const tasks = new Map();
  return {
    setTimer(fn, ms) {
      const id = nextId++;
      tasks.set(id, {fn, ms});
      return id;
    },
    clearTimer(id) {
      tasks.delete(id);
    },
    pendingCount() {
      return tasks.size;
    },
    flushAll() {
      const batch = [...tasks.entries()];
      tasks.clear();
      for (const [, task] of batch) task.fn();
    },
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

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
  assert.match(disclosureSrc, /<Builder[\s\S]*?initialCounts=\{initialCounts\}/);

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
    /if \(selectedSubjects\.length === 0\) \{\s*setCounts\(EMPTY_COUNTS\);[\s\S]{0,400}?setLoadingCounts\(false\);\s*return;\s*\}/,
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

test('createSetBuilderLoader collapses rapid 5-subject toggles into a single debounced request with final subjects', async () => {
  const timers = createManualTimers();
  const dispatched = [];
  const loader = createSetBuilderLoader(
    async (input) => {
      dispatched.push(input);
      return {ok: true, data: {counts: {all: input.subjects.length}, savedTags: null}};
    },
    {debounceMs: SET_BUILDER_DEBOUNCE_MS, setTimer: timers.setTimer, clearTimer: timers.clearTimer},
  );

  const clicks = [
    ['Anatomy'],
    ['Anatomy', 'Biochemistry'],
    ['Anatomy', 'Biochemistry', 'Physiology'],
    ['Anatomy', 'Biochemistry', 'Physiology', 'Pathology'],
    ['Anatomy', 'Biochemistry', 'Physiology', 'Pathology', 'Pharmacology'],
  ];

  const settled = [];
  for (const subjects of clicks) {
    loader.schedule({
      resolveInput: () => ({subjects, difficulty: 'any', savedTags: null, includeCounts: true, includeSavedTags: false}),
      onSettled: (res) => settled.push(res),
    });
  }

  assert.equal(dispatched.length, 0, 'no request should fire before debounce expires');
  assert.equal(timers.pendingCount(), 1, 'earlier debounce timers should be cancelled');

  timers.flushAll();
  await new Promise((r) => setTimeout(r, 0));

  assert.equal(dispatched.length, 1, '5 rapid clicks should dispatch at most 1 server action');
  assert.deepEqual(dispatched[0].subjects, clicks.at(-1));
  assert.equal(settled.length, 1);
});

test('createSetBuilderLoader enforces single-flight latest-wins coalescing while a request is in flight', async () => {
  const timers = createManualTimers();
  const gates = [];
  const dispatched = [];
  let maxConcurrent = 0;
  let active = 0;

  const loader = createSetBuilderLoader(
    (input) => {
      active += 1;
      maxConcurrent = Math.max(maxConcurrent, active);
      dispatched.push(input);
      const gate = deferred();
      gates.push(gate);
      return gate.promise.finally(() => {
        active -= 1;
      });
    },
    {debounceMs: SET_BUILDER_DEBOUNCE_MS, setTimer: timers.setTimer, clearTimer: timers.clearTimer},
  );

  const results = [];
  loader.schedule({
    resolveInput: () => ({subjects: ['Anatomy'], difficulty: 'any'}),
    onSettled: (r) => results.push({tag: 'A', r}),
  });
  timers.flushAll();
  await Promise.resolve();
  assert.equal(dispatched.length, 1);
  assert.equal(loader.isInFlight(), true);

  // While request A is still in flight, user switches to B (debounce fires) and then C (debounce fires).
  loader.schedule({
    resolveInput: () => ({subjects: ['Biochemistry'], difficulty: 'any'}),
    onSettled: (r) => results.push({tag: 'B', r}),
  });
  timers.flushAll();

  loader.schedule({
    resolveInput: () => ({subjects: ['Pathology'], difficulty: 'hard'}),
    onSettled: (r) => results.push({tag: 'C', r}),
  });
  timers.flushAll();

  assert.equal(dispatched.length, 1, 'must not launch overlapping request while request A is in flight');
  assert.equal(maxConcurrent, 1);

  // Settle request A -> loader dispatches ONLY latest snapshot C, skipping intermediate B.
  gates[0].resolve({counts: {all: 10}});
  await new Promise((r) => setTimeout(r, 0));

  assert.equal(dispatched.length, 2, 'should dispatch at most 1 follow-up request after A settles');
  assert.deepEqual(dispatched[1], {subjects: ['Pathology'], difficulty: 'hard'});
  assert.equal(maxConcurrent, 1);

  gates[1].resolve({counts: {all: 5}});
  await new Promise((r) => setTimeout(r, 0));

  assert.equal(loader.isInFlight(), false);
  assert.deepEqual(
    results.map((x) => x.tag),
    ['A', 'C'],
  );
});

test('SetBuilder caches bookmark tag summaries in savedTagsCacheRef, clears on freshnessEpoch, and skips server calls on revisit', async () => {
  // Verify SetBuilder declares savedTagsCacheRef, clears it on freshnessEpoch, and calls bankBuilderCountsAction via context.
  assert.match(setBuilderSrc, /const savedTagsCacheRef = useRef<Map<string,\s*BookmarkTagSummary>>\(new Map\(\)\);/);
  assert.match(setBuilderSrc, /countsCacheRef\.current\.clear\(\);\s*savedTagsCacheRef\.current\.clear\(\);/);
  assert.match(setBuilderSrc, /const \{bankBuilderCountsAction\} = useStudentActions\(\)\.actions;/);
  assert.doesNotMatch(setBuilderSrc, /realActions\.bankSourceCountsAction/);
  assert.doesNotMatch(setBuilderSrc, /\blistBookmarkTagsAction\b/);

  // Simulate revisiting a prior (subjects, difficulty) filter while Saved is active with both caches populated.
  const countsCache = new Map();
  const savedTagsCache = new Map();
  const timers = createManualTimers();
  let serverCalls = 0;

  const loader = createSetBuilderLoader(
    async (input) => {
      serverCalls += 1;
      return {
        ok: true,
        data: {
          counts: input.includeCounts ? {all: 15, saved: 4} : null,
          savedTags: input.includeSavedTags ? {tags: [], totalSaved: 4, untaggedCount: 4, customCount: 0, maxCustomTags: 20} : null,
        },
      };
    },
    {debounceMs: SET_BUILDER_DEBOUNCE_MS, setTimer: timers.setTimer, clearTimer: timers.clearTimer},
  );

  function selectFilter(countsKey, tagsKey, subjects, difficulty, savedSourceActive) {
    const wantCounts = !countsCache.has(countsKey);
    const wantTags = savedSourceActive && !savedTagsCache.has(tagsKey);
    if (!wantCounts && !wantTags) {
      loader.cancel();
      return {cacheHit: true};
    }
    loader.schedule({
      resolveInput: () => {
        const c = !countsCache.has(countsKey);
        const t = savedSourceActive && !savedTagsCache.has(tagsKey);
        return !c && !t ? null : {subjects, difficulty, includeCounts: c, includeSavedTags: t};
      },
      onSettled: (r, staleEpoch) => {
        if (!staleEpoch && r.ok && r.data) {
          if (r.data.counts) countsCache.set(countsKey, r.data.counts);
          if (r.data.savedTags) savedTagsCache.set(tagsKey, r.data.savedTags);
        }
      },
    });
    return {cacheHit: false};
  }

  // First visit to Anatomy|hard with Saved active -> 1 batched call.
  const first = selectFilter('Anatomy|hard', 'Anatomy|hard', ['Anatomy'], 'hard', true);
  assert.equal(first.cacheHit, false);
  timers.flushAll();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(serverCalls, 1);
  assert.equal(countsCache.has('Anatomy|hard'), true);
  assert.equal(savedTagsCache.has('Anatomy|hard'), true);

  // Re-visiting Anatomy|hard with Saved active -> synchronous cache hit, 0 server calls.
  const revisit = selectFilter('Anatomy|hard', 'Anatomy|hard', ['Anatomy'], 'hard', true);
  assert.equal(revisit.cacheHit, true);
  timers.flushAll();
  assert.equal(serverCalls, 1, 'revisiting cached (subjects, difficulty) must make 0 additional server calls');

  // Freshness epoch invalidation prevents an old in-flight response from repopulating cleared caches.
  const gate = deferred();
  const epochLoader = createSetBuilderLoader(() => gate.promise, {
    debounceMs: 0,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  let observedStale = null;
  epochLoader.schedule(
    {
      resolveInput: () => ({subjects: ['Medicine'], difficulty: 'any'}),
      onSettled: (_r, staleEpoch) => {
        observedStale = staleEpoch;
      },
    },
    0,
  );
  await Promise.resolve();
  epochLoader.invalidateEpoch();
  gate.resolve({ok: true, data: {counts: {all: 1}, savedTags: null}});
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(observedStale, true, 'in-flight response from before freshnessEpoch bump must be marked stale');
});

test('count and bookmark-tag actions are registered in NO_RETRY and fail immediately without 800ms retry delay', async () => {
  const noRetryBlock = actionsSrc.match(/const NO_RETRY = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(noRetryBlock, 'NO_RETRY Set must exist in components/student/actions.ts');
  for (const actionName of ['bankSourceCountsAction', 'listBookmarkTagsAction', 'bankBuilderCountsAction']) {
    assert.match(noRetryBlock[1], new RegExp(`'${actionName}'`), `${actionName} must be in NO_RETRY`);
  }

  let attempts = 0;
  const wrapped = createResilient(
    async () => {
      attempts += 1;
      throw new Error('simulated transport failure');
    },
    {noRetry: true, retryDelayMs: 800},
  );

  const startedAt = Date.now();
  const result = await wrapped();
  const elapsedMs = Date.now() - startedAt;

  assert.equal(attempts, 1, 'noRetry action must execute only once on transport failure');
  assert.equal(result.ok, false);
  assert.equal(result.networkError, true);
  assert.ok(elapsedMs < 200, `expected immediate failure without 800ms delay, took ${elapsedMs}ms`);
});

test('bankBuilderCounts batches source counts and bookmark tags into 1 asVerifiedPipelinedBatch checkout on a 6-click burst', async () => {
  // Verify server-side wiring and 42883 + bankSourceCounts fallbacks.
  const fnMatch = trapsSrc.match(/export async function bankBuilderCounts[\s\S]*?\n\}\n/);
  assert.ok(fnMatch, 'bankBuilderCounts must be exported from lib/traps.ts');
  assert.match(fnMatch[0], /asVerifiedPipelinedBatch\(/);
  assert.match(fnMatch[0], /traps\.bank_pool_source_counts\(\$1::text\[\],\$2,\$3,\$4::text\[\],\$5::text\[\],\$6\)/);
  assert.match(fnMatch[0], /traps\.list_bookmark_tags\(\$1::text\[\],\$2,\$3::text\[\]\)/);
  assert.match(fnMatch[0], /errorCode\(e\)!=='42883'/);
  assert.match(fnMatch[0], /bankSourceCounts\(subjects\)/);

  assert.match(studentActionsSrc, /export async function bankBuilderCountsAction\(/);
  assert.match(studentActionsSrc, /export async function bankSourceCountsAction\(/);
  assert.match(studentActionsSrc, /export async function listBookmarkTagsAction\(/);
  assert.match(actionsSrc, /bankBuilderCountsAction/);
  assert.match(previewActionsSrc, /bankBuilderCountsAction:\s*async/);

  // Measure a 6-click subject burst with Saved active through debounced loader + pipelined batch execution.
  const timers = createManualTimers();
  let reviewDbCheckouts = 0;
  const executedSql = [];

  const mockClient = {
    _queryable: true,
    _txStatus: 'I',
    async query(text, values) {
      executedSql.push({text, values});
      if (text.includes('bank_pool_source_counts')) {
        return {rows: [{r: {unseen: 5, wrong: 2, guessed_right: 1, confident_miss: 0, due_week: 3, saved: 4, noted: 1, all: 12}}]};
      }
      if (text.includes('list_bookmark_tags')) {
        return {rows: [{r: {tags: [], totalSaved: 4, untaggedCount: 4, customCount: 0, maxCustomTags: 20}}]};
      }
      return {rows: [], command: 'COMMIT'};
    },
    release() {},
  };

  let actionCalls = 0;
  const loader = createSetBuilderLoader(
    async (input) => {
      actionCalls += 1;
      const statements = [];
      if (input.includeCounts) {
        statements.push({
          sql: 'select traps.bank_pool_source_counts($1::text[],$2,$3,$4::text[]) as r',
          args: [input.subjects, null, input.difficulty, input.savedTags],
        });
      }
      if (input.includeSavedTags) {
        statements.push({
          sql: 'select traps.list_bookmark_tags($1::text[],$2) as r',
          args: [input.subjects, input.difficulty],
        });
      }
      const res = await runVerifiedPipelinedBatch(
        async () => {
          reviewDbCheckouts += 1;
          return mockClient;
        },
        '11111111-2222-3333-4444-555555555555',
        statements,
      );
      return {ok: true, data: {counts: res[0].rows[0].r, savedTags: res[1].rows[0].r}};
    },
    {debounceMs: SET_BUILDER_DEBOUNCE_MS, setTimer: timers.setTimer, clearTimer: timers.clearTimer},
  );

  const sixSubjects = ['Anatomy', 'Biochemistry', 'Physiology', 'Pathology', 'Pharmacology', 'Microbiology'];
  let finalResult = null;
  for (let i = 1; i <= sixSubjects.length; i++) {
    const picked = sixSubjects.slice(0, i);
    loader.schedule({
      resolveInput: () => ({
        subjects: picked,
        difficulty: 'any',
        savedTags: null,
        includeCounts: true,
        includeSavedTags: true,
      }),
      onSettled: (r) => {
        finalResult = r;
      },
    });
  }

  timers.flushAll();
  await new Promise((r) => setTimeout(r, 0));

  assert.equal(actionCalls, 1, '6-click subject burst with Saved active should collapse to 1 batched action');
  assert.equal(reviewDbCheckouts, 1, 'batched action should use exactly 1 reviewDb checkout');
  assert.equal(executedSql.length, 4, '1 pipelined tx: begin+claims, bank_pool_source_counts, list_bookmark_tags, commit');
  assert.match(executedSql[1].text, /traps\.bank_pool_source_counts/);
  assert.deepEqual(executedSql[1].values[0], sixSubjects);
  assert.match(executedSql[2].text, /traps\.list_bookmark_tags/);
  assert.deepEqual(executedSql[2].values[0], sixSubjects);
  assert.equal(finalResult?.data?.counts?.saved, 4);
  assert.equal(finalResult?.data?.savedTags?.totalSaved, 4);
});

test('SetBuilder shows Updating count… during debounced fetches and recovers from async action rejections', () => {
  assert.match(
    setBuilderSrc,
    /const startLabel = noSubjects\s*\?\s*'Pick at least one subject'\s*:\s*loadingCounts\s*\?\s*'Updating count…'/,
  );
  // startSet catches rejections for both timed block and untimed practice runs
  assert.match(
    setBuilderSrc,
    /try \{[\s\S]*?await realActions\.startCustomBlockAction\([\s\S]*?\} catch \{[\s\S]*?setStartError\(/,
  );
  assert.match(
    setBuilderSrc,
    /try \{[\s\S]*?await realActions\.createCustomRunAction\([\s\S]*?\} catch \{[\s\S]*?setStartError\(/,
  );
  // Conflict discard handler resets discardingConflict in finally and sets startError on rejection
  assert.match(
    setBuilderSrc,
    /setDiscardingConflict\(true\);\s*try \{[\s\S]*?await realActions\.discardMockAction\(null\)[\s\S]*?\} catch \{[\s\S]*?setStartError\([\s\S]*?\} finally \{\s*setDiscardingConflict\(false\);\s*\}/,
  );
});