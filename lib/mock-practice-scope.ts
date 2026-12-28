export type MockPracticeScope =
  | 'sure_wrong'
  | 'wrong'
  | 'skipped'
  | 'marked'
  | 'slow'
  | 'rushed_wrong'
  | 'needs_review'
  | 'wrong_or_skipped'
  | 'correct'
  | 'changed';

export type MockReviewFilter =
  | 'all'
  | 'wrong'
  | 'skipped'
  | 'marked'
  | 'correct'
  | 'slow'
  | 'rushed_wrong'
  | 'changed';

export const MOCK_PRACTICE_SCOPES: ReadonlyArray<MockPracticeScope> = [
  'sure_wrong',
  'wrong',
  'skipped',
  'marked',
  'slow',
  'rushed_wrong',
  'needs_review',
  'wrong_or_skipped',
  'correct',
  'changed',
];

export const MOCK_REVIEW_FILTERS: ReadonlyArray<MockReviewFilter> = [
  'all',
  'wrong',
  'skipped',
  'marked',
  'correct',
  'slow',
  'rushed_wrong',
  'changed',
];

export const MOCK_SCOPE_TITLES: Record<MockPracticeScope, string> = {
  sure_wrong: 'Confident misses from your mock',
  wrong: 'Wrong answers from your mock',
  skipped: 'Skipped questions from your mock',
  marked: 'Marked questions from your mock',
  slow: 'Slow questions from your mock',
  rushed_wrong: 'Rushed wrong answers from your mock',
  needs_review: 'Questions to review from your mock',
  wrong_or_skipped: 'Wrong & skipped questions from your mock',
  correct: 'Correct answers from your mock',
  changed: 'Changed answers from your mock',
};

export function parseMockPracticeScope(raw?: string | null): MockPracticeScope {
  if (!raw) return 'sure_wrong';
  const normalized = raw.trim().toLowerCase();
  for (const scope of MOCK_PRACTICE_SCOPES) {
    if (scope === normalized) return scope;
  }
  return 'sure_wrong';
}

export function parseMockReviewFilter(raw?: string | null): MockReviewFilter {
  if (typeof raw !== 'string' || !raw) return 'all';
  const normalized = raw.trim().toLowerCase();
  for (const filter of MOCK_REVIEW_FILTERS) {
    if (filter === normalized) return filter;
  }
  return 'all';
}

export type MockReviewCounts = {
  all: number;
  wrong: number;
  skipped: number;
  marked: number;
  correct: number;
  sureMisses: number;
  slow: number;
  rushedWrong: number;
  needsReview: number;
  changed: number;
};

export type ReviewPracticeScopeFilter = {
  subject?: string | null;
  sectionIndex?: number | null;
};

export type ReviewPracticeAction = {
  scope: MockPracticeScope;
  count: number;
  label: string;
  helper: string;
};

export function parseMockSectionParam(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const oneBased = Number(trimmed);
  if (!Number.isSafeInteger(oneBased) || oneBased < 1) return null;
  return oneBased - 1;
}

export function formatMockPracticeTitle(
  scope: MockPracticeScope,
  scopeFilter?: ReviewPracticeScopeFilter,
): string {
  const base = MOCK_SCOPE_TITLES[scope];
  const parts: string[] = [];
  if (
    typeof scopeFilter?.sectionIndex === 'number' &&
    Number.isInteger(scopeFilter.sectionIndex) &&
    scopeFilter.sectionIndex >= 0
  ) {
    parts.push(`Section ${scopeFilter.sectionIndex + 1}`);
  }
  const subject = scopeFilter?.subject?.trim();
  if (subject) parts.push(subject);
  return parts.length > 0 ? `${base} · ${parts.join(' · ')}` : base;
}

export function buildMockReviewQuery(params: {
  filter?: MockReviewFilter | null;
  sectionIndex?: number | null;
  subject?: string | null;
  q?: number | null;
}): string {
  const sp = new URLSearchParams();
  if (params.filter && params.filter !== 'all') sp.set('filter', params.filter);
  if (
    typeof params.sectionIndex === 'number' &&
    Number.isInteger(params.sectionIndex) &&
    params.sectionIndex >= 0
  ) {
    sp.set('section', String(params.sectionIndex + 1));
  }
  const subject = params.subject?.trim();
  if (subject) sp.set('subject', subject);
  if (typeof params.q === 'number' && Number.isInteger(params.q) && params.q >= 1) {
    sp.set('q', String(params.q));
  }
  return sp.toString();
}

export function buildMockPracticeHref(params: {
  sessionId: string;
  scope: MockPracticeScope;
  filter?: MockReviewFilter | null;
  sectionIndex?: number | null;
  subject?: string | null;
  q?: number | null;
}): string {
  const sp = new URLSearchParams();
  sp.set('mock', params.sessionId);
  sp.set('scope', params.scope);
  sp.set('from', 'review');
  if (params.filter && params.filter !== 'all') sp.set('filter', params.filter);
  if (
    typeof params.sectionIndex === 'number' &&
    Number.isInteger(params.sectionIndex) &&
    params.sectionIndex >= 0
  ) {
    sp.set('section', String(params.sectionIndex + 1));
  }
  const subject = params.subject?.trim();
  if (subject) sp.set('subject', subject);
  if (typeof params.q === 'number' && Number.isInteger(params.q) && params.q >= 1) {
    sp.set('q', String(params.q));
  }
  return `/practice?${sp.toString()}`;
}

function questionWord(count: number): string {
  return count === 1 ? 'question' : 'questions';
}

function normalizeScopeFilter(scopeFilter?: ReviewPracticeScopeFilter): {
  subject: string | null;
  sectionLabel: string | null;
} {
  const subject = scopeFilter?.subject?.trim() || null;
  const sectionLabel =
    typeof scopeFilter?.sectionIndex === 'number' &&
    Number.isInteger(scopeFilter.sectionIndex) &&
    scopeFilter.sectionIndex >= 0
      ? `Section ${scopeFilter.sectionIndex + 1}`
      : null;
  return {subject, sectionLabel};
}

function formatScopedLabel(
  count: number,
  descriptor: string | null,
  scopeFilter?: ReviewPracticeScopeFilter,
): string {
  const {subject, sectionLabel} = normalizeScopeFilter(scopeFilter);
  const qualifier = subject ?? sectionLabel;
  const trailingSection = subject && sectionLabel ? ` (${sectionLabel})` : '';
  const words = [descriptor, qualifier].filter(Boolean).join(' ');
  if (!descriptor) {
    return words
      ? `Practise ${count} ${words} ${questionWord(count)} to review${trailingSection}`
      : `Practise ${count} ${questionWord(count)} to review`;
  }
  return `Practise ${count} ${words} ${questionWord(count)}${trailingSection}`;
}

function drillPrefix(
  count: number,
  descriptor: string,
  scopeFilter?: ReviewPracticeScopeFilter,
): string {
  const {subject, sectionLabel} = normalizeScopeFilter(scopeFilter);
  const qualifier = subject ?? sectionLabel;
  const inSection = subject && sectionLabel ? ` in ${sectionLabel}` : '';
  const words = [descriptor, qualifier].filter(Boolean).join(' ');
  return count === 1
    ? `Drills 1 ${words} question${inSection} from this mock in blind practice mode`
    : `Drills all ${count} ${words} questions${inSection} from this mock in blind practice mode`;
}

export function resolveReviewPracticeAction(
  filter: MockReviewFilter,
  counts: MockReviewCounts,
  scopeFilter?: ReviewPracticeScopeFilter,
): ReviewPracticeAction | null {
  switch (filter) {
    case 'changed': {
      if (counts.changed <= 0) return null;
      return {
        scope: 'changed',
        count: counts.changed,
        label: formatScopedLabel(counts.changed, 'changed', scopeFilter),
        helper: drillPrefix(counts.changed, 'changed', scopeFilter),
      };
    }
    case 'all': {
      if (counts.needsReview <= 0) return null;
      const n = counts.needsReview;
      return {
        scope: 'needs_review',
        count: n,
        label: formatScopedLabel(n, null, scopeFilter),
        helper: drillPrefix(n, 'wrong, skipped, or marked', scopeFilter),
      };
    }
    case 'wrong': {
      if (counts.wrong <= 0) return null;
      return {
        scope: 'wrong',
        count: counts.wrong,
        label: formatScopedLabel(counts.wrong, 'wrong', scopeFilter),
        helper: drillPrefix(counts.wrong, 'wrong', scopeFilter),
      };
    }
    case 'skipped': {
      if (counts.skipped <= 0) return null;
      return {
        scope: 'skipped',
        count: counts.skipped,
        label: formatScopedLabel(counts.skipped, 'skipped', scopeFilter),
        helper: drillPrefix(counts.skipped, 'skipped', scopeFilter),
      };
    }
    case 'marked': {
      if (counts.marked <= 0) return null;
      return {
        scope: 'marked',
        count: counts.marked,
        label: formatScopedLabel(counts.marked, 'marked', scopeFilter),
        helper: drillPrefix(counts.marked, 'marked', scopeFilter),
      };
    }
    case 'correct': {
      if (counts.correct <= 0) return null;
      return {
        scope: 'correct',
        count: counts.correct,
        label: formatScopedLabel(counts.correct, 'correct', scopeFilter),
        helper: drillPrefix(counts.correct, 'correct', scopeFilter),
      };
    }
    case 'slow': {
      if (counts.slow <= 0) return null;
      return {
        scope: 'slow',
        count: counts.slow,
        label: formatScopedLabel(counts.slow, 'slow', scopeFilter),
        helper: drillPrefix(counts.slow, 'slow', scopeFilter),
      };
    }
    case 'rushed_wrong': {
      if (counts.rushedWrong <= 0) return null;
      return {
        scope: 'rushed_wrong',
        count: counts.rushedWrong,
        label: formatScopedLabel(counts.rushedWrong, 'rushed wrong', scopeFilter),
        helper: drillPrefix(counts.rushedWrong, 'rushed wrong', scopeFilter),
      };
    }
  }
}
