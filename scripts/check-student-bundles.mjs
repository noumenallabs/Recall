#!/usr/bin/env node
/**
 * Measures First Load JS (raw and gzipped) across student routes from
 * `.next/diagnostics/route-bundle-stats.json` and checks chunk purity.
 *
 * Usage:
 *   node scripts/check-student-bundles.mjs
 *   node scripts/check-student-bundles.mjs --write-snapshot /tmp/before.json
 *   node scripts/check-student-bundles.mjs --compare /tmp/before.json
 *   node scripts/check-student-bundles.mjs --json
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

const ROOT = process.cwd();
const DEFAULT_STATS_PATH = resolve(ROOT, '.next/diagnostics/route-bundle-stats.json');

export const STUDENT_ROUTES = [
  '/',
  '/practice',
  '/bank',
  '/bank/practice',
  '/bank/[subject]',
  '/progress',
  '/settings',
  '/traps',
  '/mock',
  '/mock/review/[session]',
  '/offline-practice',
];

const PREVIEW_FIXTURE_RULE = {label: 'PREVIEW_INDEX / previewActions', pattern: 'Fixture concept A'};

const EXAM_TOOL_RULES = [
  {label: 'lib/lab-values (electrolytes-abg)', pattern: 'electrolytes-abg'},
  {label: 'LabReferencePanel (Search lab values)', pattern: 'Search lab values'},
  {label: 'BasicCalculator (Calculator keypad)', pattern: 'Calculator keypad'},
];

// Routes that open the exam tools but have no First Load budget of their own.
export const EXTRA_EXAM_TOOL_ROUTES = ['/study', '/diagnostic', '/recheck', '/contrast/[cardId]', '/preview/[screen]'];

const PRACTICE_ROUTE_PURITY_RULES = [
  {label: 'Charts (CalibrationGauge ms2-coach-gauge)', pattern: 'ms2-coach-gauge'},
  {label: 'lib/mock-exam (NEET-PG profile)', pattern: 'NEET-PG (5×36, +4/-1)'},
  {label: 'lib/mock-exam (INI-CET profile)', pattern: 'INI-CET (4×50, +1/-⅓)'},
  {label: 'QuestionIssueForm (Report an issue with this question)', pattern: 'Report an issue with this question'},
  {label: 'QuestionNoteEditor (Add a short mnemonic)', pattern: 'Add a short mnemonic or rule to remember next time'},
  {label: 'BookmarkTagBar (Revision labels and tags)', pattern: 'Revision labels and tags'},
  {label: 'PairedRecall (Repeat accuracy by baseline confidence)', pattern: 'Repeat accuracy by baseline confidence'},
  {label: 'AnswerStrip (Your answers in this set)', pattern: 'Your answers in this set'},
  {label: 'FirstQuestionNote (First question guide)', pattern: 'First question guide'},
  {label: 'ReconnectSyncSummary (Review synced items)', pattern: 'Review synced items'},
  {label: 'Palette (answered and marked for review)', pattern: 'answered and marked for review'},
  {label: 'MissPicker (Why did you miss it?)', pattern: 'Why did you miss it?'},
  {label: 'GuestSaveSummaryStrip (summary-guest-save)', pattern: 'summary-guest-save'},
  {label: 'PracticeSessionSummary (data-practice-summary)', pattern: 'data-practice-summary'},
];

const ROUTE_PURITY_RULES = {
  '/practice': PRACTICE_ROUTE_PURITY_RULES,
  '/bank/practice': PRACTICE_ROUTE_PURITY_RULES,
  '/offline-practice': PRACTICE_ROUTE_PURITY_RULES,
  '/bank': [
    {label: 'SetBuilder', pattern: 'Server-graded on submit. Keys stay locked until time ends.'},
    {label: 'ManageTagsSheet', pattern: 'Your custom tags'},
    {label: 'BookmarkTagBar', pattern: 'Revision labels and tags'},
    {label: 'QuestionNoteEditor', pattern: 'Note cleared.'},
  ],
  '/settings': [
    {label: 'lib/bulk-import (parseAnkiTsv)', pattern: 'parseAnkiTsv'},
    {label: 'BulkImportReview', pattern: 'Review imported traps before saving'},
    {label: 'HomeTour (HOME_TOUR_KEY)', pattern: 'tour-offer'},
    {label: 'usePracticeSession (resolvePracticeShortcut)', pattern: 'resolvePracticeShortcut'},
  ],
  '/progress': [
    {label: 'SubjectDrilldownDrawer (Full concept map)', pattern: 'Full concept map'},
    {label: 'ActivityCalendar (Study calendar)', pattern: 'Study calendar'},
    {label: 'AccuracyTrend (Previous day)', pattern: 'Previous day'},
    {label: 'MockScoreTrend (Previous mock)', pattern: 'Previous mock'},
  ],
  '/mock': [
    {label: 'MockExamRunner (Yes, grade my paper)', pattern: 'Yes, grade my paper'},
    {label: 'HighlightableStem (tap a highlighted word to remove it)', pattern: 'tap a highlighted word to remove it'},
    {label: 'ReadingControlsButton (Reading controls)', pattern: 'Reading controls'},
    {label: 'Palette (mp-palette__cell)', pattern: 'mp-palette__cell'},
    {label: 'ConfidenceStrip (q2-confidence)', pattern: 'q2-confidence'},
    {label: 'OptionButton (ui-option)', pattern: 'ui-option'},
    {label: 'MockScoreTrend (Previous mock)', pattern: 'Previous mock'},
  ],
  '/traps': [
    {label: 'Palette', pattern: 'Palette'},
    {label: 'ConfidenceStrip', pattern: 'ConfidenceStrip'},
    {label: 'useDialogFocusTrap', pattern: 'useDialogFocusTrap'},
  ],
};

const PURITY_RULES = [
  ...STUDENT_ROUTES.map((route) => ({
    route,
    forbidden: [PREVIEW_FIXTURE_RULE, ...EXAM_TOOL_RULES, ...(ROUTE_PURITY_RULES[route] ?? [])],
  })),
  ...EXTRA_EXAM_TOOL_ROUTES.map((route) => ({route, forbidden: EXAM_TOOL_RULES})),
];

function parseArgs(argv) {
  const args = {statsPath: DEFAULT_STATS_PATH, comparePath: null, writeSnapshotPath: null, json: false, strict: false};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--stats' && argv[i + 1]) args.statsPath = resolve(ROOT, argv[++i]);
    else if (a === '--compare' && argv[i + 1]) args.comparePath = resolve(ROOT, argv[++i]);
    else if (a === '--write-snapshot' && argv[i + 1]) args.writeSnapshotPath = resolve(ROOT, argv[++i]);
    else if (a === '--json') args.json = true;
    else if (a === '--strict') args.strict = true;
  }
  return args;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

export function measure(statsPath, rootDir = ROOT) {
  if (!existsSync(statsPath)) {
    throw new Error(`Missing ${statsPath}. Run \`npm run build\` first.`);
  }
  const stats = JSON.parse(readFileSync(statsPath, 'utf8'));
  if (!Array.isArray(stats)) {
    throw new Error(`Invalid stats in ${statsPath}: expected a JSON array.`);
  }
  const chunkCache = new Map();

  const loadChunk = (relPath) => {
    if (!chunkCache.has(relPath)) {
      const fullPath = resolve(rootDir, relPath);
      const buf = readFileSync(fullPath);
      chunkCache.set(relPath, {
        rawBytes: buf.length,
        gzBytes: gzipSync(buf).length,
        text: buf.toString('utf8'),
      });
    }
    return chunkCache.get(relPath);
  };

  const monitoredRoutes = [...new Set([...STUDENT_ROUTES, ...EXTRA_EXAM_TOOL_ROUTES])];
  const validatedChunksByRoute = new Map();
  const validationErrors = [];

  for (const route of monitoredRoutes) {
    const entry = stats.find((s) => s && typeof s === 'object' && s.route === route);
    if (!entry) {
      validationErrors.push({
        route,
        reason: 'missing from route-bundle-stats.json',
      });
      continue;
    }
    const chunkPaths = entry.firstLoadChunkPaths;
    if (!Array.isArray(chunkPaths) || chunkPaths.length === 0) {
      validationErrors.push({
        route,
        reason: 'missing or empty firstLoadChunkPaths',
      });
      continue;
    }
    if (chunkPaths.some((cp) => typeof cp !== 'string' || cp.trim().length === 0)) {
      validationErrors.push({
        route,
        reason: 'firstLoadChunkPaths must contain only non-empty strings',
      });
      continue;
    }
    validatedChunksByRoute.set(route, chunkPaths);
  }

  const routes = [];
  for (const route of STUDENT_ROUTES) {
    const chunkPaths = validatedChunksByRoute.get(route);
    if (!chunkPaths) continue;
    let rawBytes = 0;
    let gzBytes = 0;
    const chunks = [];
    for (const cp of chunkPaths) {
      const info = loadChunk(cp);
      rawBytes += info.rawBytes;
      gzBytes += info.gzBytes;
      chunks.push({path: cp, file: basename(cp), rawBytes: info.rawBytes, gzBytes: info.gzBytes});
    }
    routes.push({
      route,
      rawBytes,
      gzBytes,
      chunkCount: chunks.length,
      chunks,
    });
  }

  const purityViolations = [];
  for (const rule of PURITY_RULES) {
    const chunkPaths = validatedChunksByRoute.get(rule.route);
    if (!chunkPaths) continue;
    for (const cp of chunkPaths) {
      const info = loadChunk(cp);
      for (const check of rule.forbidden) {
        if (info.text.includes(check.pattern)) {
          purityViolations.push({
            route: rule.route,
            chunk: basename(cp),
            label: check.label,
          });
        }
      }
    }
  }

  return {routes, purityViolations, validationErrors};
}

function runCli(argv) {
  const args = parseArgs(argv);
  const report = measure(args.statsPath);

  if (args.writeSnapshotPath) {
    const snapshot = Object.fromEntries(
      report.routes.map((r) => [r.route, {rawBytes: r.rawBytes, gzBytes: r.gzBytes, chunkCount: r.chunkCount}]),
    );
    writeFileSync(args.writeSnapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  }

  const baseline = args.comparePath && existsSync(args.comparePath)
    ? JSON.parse(readFileSync(args.comparePath, 'utf8'))
    : null;

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          routes: report.routes,
          purityViolations: report.purityViolations,
          validationErrors: report.validationErrors,
          baseline,
        },
        null,
        2,
      ),
    );
  } else {
    const header = baseline
      ? `${'Route'.padEnd(20)} ${'Raw'.padStart(10)} ${'Gzip'.padStart(10)} ${'Delta gz'.padStart(11)} ${'Chunks'.padStart(7)}`
      : `${'Route'.padEnd(20)} ${'Raw'.padStart(10)} ${'Gzip'.padStart(10)} ${'Chunks'.padStart(7)}`;
    console.log(header);
    console.log('-'.repeat(header.length));
    for (const r of report.routes) {
      const base = baseline?.[r.route];
      const delta = base ? `${((r.gzBytes - base.gzBytes) / 1024 >= 0 ? '+' : '')}${((r.gzBytes - base.gzBytes) / 1024).toFixed(2)} KB` : null;
      const row = baseline
        ? `${r.route.padEnd(20)} ${formatKb(r.rawBytes).padStart(10)} ${formatKb(r.gzBytes).padStart(10)} ${(delta ?? 'n/a').padStart(11)} ${String(r.chunkCount).padStart(7)}`
        : `${r.route.padEnd(20)} ${formatKb(r.rawBytes).padStart(10)} ${formatKb(r.gzBytes).padStart(10)} ${String(r.chunkCount).padStart(7)}`;
      console.log(row);
    }
    console.log('');
    if (report.validationErrors.length > 0) {
      console.log(`Bundle stats validation: FAIL (${report.validationErrors.length} error(s))`);
      for (const err of report.validationErrors) {
        console.log(`  - ${err.route}: ${err.reason}`);
      }
    }
    if (report.purityViolations.length > 0) {
      console.log(`Chunk purity checks: ${report.purityViolations.length} violation(s)`);
      for (const v of report.purityViolations) {
        console.log(`  - ${v.route}: ${v.chunk} contains ${v.label}`);
      }
    } else if (report.validationErrors.length === 0) {
      console.log('Chunk purity checks: PASS (0 violations)');
    }
  }

  if (args.strict && (report.purityViolations.length > 0 || report.validationErrors.length > 0)) {
    process.exit(1);
  }
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runCli(process.argv.slice(2));
}
