import type {BankConcept, BankFilter} from './traps';
import type {SetSize} from './paged-run';

/** Link to a set of questions in the Questions tab. A concept set also names its subject. */
export function practiceHref(
  target: {subject?: string | null; concept?: string | null; item?: string | null},
  filter: BankFilter,
  size?: SetSize,
) {
  const q = new URLSearchParams();
  if (target.subject) q.set('subject', target.subject);
  if (target.concept) q.set('concept', target.concept);
  if (target.item) q.set('item', target.item);
  q.set('filter', filter);
  if (size) q.set('size', String(size));
  return `/bank/practice?${q}`;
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
