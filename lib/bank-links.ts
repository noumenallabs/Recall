import type {BankConcept, BankFilter, BankSource, MissReason} from './traps';
import type {SetSize} from './paged-run';

/** Link to a set of questions in the Questions tab. A concept set also names its subject. */
export function practiceHref(
  target: {subject?: string | null; concept?: string | null},
  filter: BankFilter,
  size?: SetSize,
) {
  const q = new URLSearchParams();
  if (target.subject) q.set('subject', target.subject);
  if (target.concept) q.set('concept', target.concept);
  q.set('filter', filter);
  if (size) q.set('size', String(size));
  return `/bank/practice?${q}`;
}

/** Link to a targeted custom practice set for a subject, prioritizing mistakes, confident misses, or due reviews. */
export function subjectPracticeHref(
  subject: string,
  opts?: {hasWrong?: boolean; hasDue?: boolean; confidentMissOnly?: boolean; includeUnseen?: boolean},
): string {
  const q = new URLSearchParams();
  if (opts?.confidentMissOnly) {
    q.set('custom', '1');
    q.set('subjects', subject);
    q.set('sources', 'confident_miss');
    return `/bank/practice?${q}`;
  }
  const sources: BankSource[] = [];
  if (opts?.hasWrong) sources.push('wrong');
  if (opts?.hasDue) sources.push('due_week');
  if (opts?.includeUnseen) sources.push('unseen');
  if (sources.length > 0) {
    q.set('custom', '1');
    q.set('subjects', subject);
    q.set('sources', sources.join(','));
    return `/bank/practice?${q}`;
  }
  return practiceHref({subject}, 'all');
}

/** Link for a non-zero Why you missed reason row on Mark sheet. */
export function missReasonHref(reason: MissReason): string {
  if (reason === 'mixed_up') return '/contrast';
  if (reason === 'trap') return '/bank/practice?custom=1&sources=confident_miss,wrong';
  return '/bank/practice?custom=1&sources=wrong';
}

export type ConceptState = 'done' | 'progress' | 'weak' | 'unseen';

/** Done: every question answered, none wrong. Weak: any wrong last time. */
export function conceptState(c: Pick<BankConcept, 'total' | 'answered' | 'wrong'>): ConceptState {
  if (c.wrong > 0) return 'weak';
  if (c.answered === 0) return 'unseen';
  return c.answered >= c.total ? 'done' : 'progress';
}

/** Concepts in reading order: case and accents ignored, so "Acquired" sits with "AIRE". */
export function byTitle<T extends {title: string}>(list: T[]) {
  return [...list].sort((a, b) => a.title.localeCompare(b.title, 'en', {sensitivity: 'base', numeric: true}));
}
