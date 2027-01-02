// Pure types and formatting helpers for server-backed custom QBank runs.
import {
  PRESET_BOOKMARK_TAGS,
  UNTAGGED_TAG_KEY,
  type BookmarkTag,
} from './bookmark-tags.ts';
import type {BankDifficulty, BankSource, DueDaysWindow, SetSize} from './paged-run.ts';

export const MAX_CUSTOM_RUN_CONCEPTS = 50;

export type CustomRunStatus = 'active' | 'completed';

export type CustomRun = {
  runId: string;
  seed: string;
  subjects: string[] | null;
  concepts?: string[] | null;
  conceptTitles?: string[] | null;
  sources: BankSource[];
  difficulty: BankDifficulty;
  savedTags?: string[] | null;
  checkpointSize: SetSize;
  blockSize?: number | null;
  durationMinutes?: number | null;
  remainingMs?: number | null;
  cram?: boolean;
  dueDays?: DueDaysWindow;
  resumeHash: string | null;
  resumeItemId: string | null;
  answeredCount: number;
  correctCount: number;
  status: CustomRunStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

const SOURCE_LABELS: Record<BankSource, string> = {
  unseen: 'Unseen',
  wrong: 'Wrong',
  guessed_right: 'Guessed right',
  confident_miss: 'Sure but wrong',
  due_week: 'Due soon',
  saved: 'Saved',
  noted: 'Has note',
  all: 'All',
};

const DIFFICULTY_LABELS: Record<BankDifficulty, string> = {
  any: '',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

export function customRunHref(runId: string): string {
  return `/bank/practice?custom=1&runId=${encodeURIComponent(runId)}`;
}

export function isTimedTutorRun<T extends Pick<CustomRun, 'blockSize' | 'durationMinutes'>>(
  run: T | null | undefined,
): run is T & {blockSize: number; durationMinutes: number} {
  return Boolean(
    run &&
      typeof run.blockSize === 'number' &&
      run.blockSize > 0 &&
      typeof run.durationMinutes === 'number' &&
      run.durationMinutes > 0,
  );
}

export function formatCountdownClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function resolveRunTagLabel(
  key: string,
  tags: ReadonlyArray<Pick<BookmarkTag, 'key' | 'label'>>,
): string {
  if (key === UNTAGGED_TAG_KEY) return 'Untagged';
  const normalized = key.toLowerCase();
  const match = tags.find((t) => t.key === key || t.key.toLowerCase() === normalized);
  if (match) return match.label;
  const preset = PRESET_BOOKMARK_TAGS.find((t) => t.key === key);
  return preset ? preset.label : 'Deleted tag';
}

function formatSavedTagsSummary(
  savedTags: readonly string[] | null | undefined,
  tags: ReadonlyArray<Pick<BookmarkTag, 'key' | 'label'>>,
): string {
  if (!savedTags || savedTags.length === 0) return '';
  const labels: string[] = [];
  for (const key of savedTags) {
    if (typeof key !== 'string' || !key.trim()) continue;
    const label = resolveRunTagLabel(key, tags);
    if (!labels.includes(label)) labels.push(label);
  }
  if (labels.length === 0) return '';
  if (labels.length <= 2) return labels.join(', ');
  return `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`;
}

function formatConceptsSummary(
  concepts: readonly string[] | null | undefined,
  conceptTitles: readonly string[] | null | undefined,
): string {
  const titles = (conceptTitles ?? []).map((t) => t.trim()).filter(Boolean);
  if (titles.length > 0) {
    if (titles.length <= 2) return titles.join(', ');
    return `${titles.slice(0, 2).join(', ')} +${titles.length - 2} more`;
  }
  const count = concepts?.filter(Boolean).length ?? 0;
  if (count === 0) return '';
  return count === 1 ? '1 topic' : `${count} topics`;
}

/** Concise scope title for a custom run row, e.g. "Medicine · Acute kidney injury (AKI), Anion gap · Unseen". */
export function formatCustomRunTitle(
  run: Pick<CustomRun, 'subjects' | 'concepts' | 'conceptTitles' | 'sources' | 'difficulty' | 'savedTags' | 'cram' | 'dueDays'>,
  tags: ReadonlyArray<Pick<BookmarkTag, 'key' | 'label'>> = [],
): string {
  const subjectsPart =
    !run.subjects || run.subjects.length === 0
      ? 'All subjects'
      : run.subjects.length <= 2
        ? run.subjects.join(', ')
        : `${run.subjects.slice(0, 2).join(', ')} +${run.subjects.length - 2} more`;

  const conceptsPart = formatConceptsSummary(run.concepts, run.conceptTitles);
  const savedTagsSummary = formatSavedTagsSummary(run.savedTags, tags);
  const formatSource = (source: BankSource): string => {
    const base = SOURCE_LABELS[source] ?? source;
    if (source === 'saved' && savedTagsSummary) return `${base} (${savedTagsSummary})`;
    if (source === 'due_week' && run.dueDays && run.dueDays !== 7) return `${base} (${run.dueDays}d)`;
    return base;
  };

  const nonAllSources = run.sources.filter((s) => s !== 'all');
  const savedIncludedInSourcePart =
    nonAllSources.length <= 2 ? nonAllSources.includes('saved') : nonAllSources[0] === 'saved';
  const sourcePart =
    nonAllSources.length === 0
      ? ''
      : nonAllSources.length <= 2
        ? nonAllSources.map(formatSource).join(', ')
        : `${formatSource(nonAllSources[0])} +${nonAllSources.length - 1}`;

  const extraSavedTagsPart =
    savedTagsSummary && !savedIncludedInSourcePart ? `${SOURCE_LABELS.saved} (${savedTagsSummary})` : '';

  const diffPart = DIFFICULTY_LABELS[run.difficulty] ?? '';

  const parts = [subjectsPart];
  if (conceptsPart) parts.push(conceptsPart);
  if (sourcePart) parts.push(sourcePart);
  if (extraSavedTagsPart) parts.push(extraSavedTagsPart);
  if (diffPart) parts.push(diffPart);
  if (!sourcePart && !extraSavedTagsPart && !diffPart) parts.push('All questions');
  if (run.cram) parts.push('Cram');
  return parts.join(' · ');
}

/** Concise relative time string for Recent custom sets rows. */
export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  return new Date(ts).toLocaleDateString('en-IN', {day: 'numeric', month: 'short'});
}

export function customRunAccuracyPct(answeredCount: number, correctCount: number): number | null {
  if (answeredCount <= 0) return null;
  return Math.round((correctCount / answeredCount) * 100);
}

/** Whether QuizFlow must fire a follow-up updateCustomRunAction after grading (rolling-deploy fallback). */
export function shouldPersistCustomRunAfterAnswer(
  runId: string | null | undefined,
  customRunUpdated: boolean | undefined,
): boolean {
  return Boolean(runId) && customRunUpdated !== true;
}

/** Whether MissPicker must fetch contrastCardAfterMissesAction (rolling-deploy fallback when reveal omitted contrastCard). */
export function shouldFetchContrastAfterMisses(
  initialContrastCard: unknown,
  conceptId: string | null | undefined,
): boolean {
  return initialContrastCard === undefined && Boolean(conceptId);
}
