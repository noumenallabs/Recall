import type {BankConcept, BankFilter} from './traps';
import type {SetSize} from './paged-run';

export type PracticeOrigin = 'progress';

/** Strict allowlist parser for the optional `from` return-origin query parameter on /bank/practice. */
export function parsePracticeOrigin(raw: string | null | undefined): PracticeOrigin | null {
  return raw === 'progress' ? 'progress' : null;
}

/** Link to a set of questions in the Questions tab. A concept set also names its subject. */
export function practiceHref(
  target: {subject?: string | null; concept?: string | null},
  filter: BankFilter,
  size?: SetSize,
  from?: PracticeOrigin,
) {
  const q = new URLSearchParams();
  if (target.subject) q.set('subject', target.subject);
  if (target.concept) q.set('concept', target.concept);
  q.set('filter', filter);
  if (size) q.set('size', String(size));
  if (from) q.set('from', from);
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

/** Maximum number of concepts shown inline inside an expanded Mark sheet subject drawer. */
export const MAX_INLINE_CONCEPTS = 8;

/**
 * Ranks concepts inside a subject weakest first:
 * 1. Highest wrong count descending
 * 2. Lowest accuracy ascending (answered concepts before unseen when wrong === 0)
 * 3. Deterministic alphabetical title order
 */
export function rankWeakConcepts<T extends Pick<BankConcept, 'title' | 'answered' | 'correct' | 'wrong'>>(
  concepts: ReadonlyArray<T>,
): T[] {
  return [...concepts].sort((a, b) => {
    if (b.wrong !== a.wrong) return b.wrong - a.wrong;
    const accA = a.answered > 0 ? a.correct / a.answered : 1.01;
    const accB = b.answered > 0 ? b.correct / b.answered : 1.01;
    if (accA !== accB) return accA - accB;
    return a.title.localeCompare(b.title, 'en', {sensitivity: 'base', numeric: true});
  });
}

/** Direct practice link for a concept: uses filter=wrong whenever wrong answers exist. */
export function conceptPracticeHref(
  subject: string,
  concept: Pick<BankConcept, 'conceptId' | 'total' | 'answered' | 'wrong'>,
  from?: PracticeOrigin,
): string {
  const filter: BankFilter = concept.wrong > 0 ? 'wrong' : concept.answered < concept.total ? 'unseen' : 'all';
  return practiceHref({subject, concept: concept.conceptId}, filter, undefined, from);
}

export interface SubjectPracticeAction {
  filter: BankFilter;
  count: number;
  label: string;
  href: string;
}

/**
 * Resolves the primary practice action for a subject from its loaded concept summary:
 * - `wrong` ("Fix mistakes (N)") when any wrong answers exist
 * - `unseen` ("New questions (N)") when zero wrong answers and unseen questions exist
 * - `all` ("Practise all (N)") when all questions are answered and totalQuestions > 0
 * - `null` when the subject has zero questions
 */
export function resolveSubjectPracticeAction(
  subject: string,
  concepts: ReadonlyArray<Pick<BankConcept, 'total' | 'answered' | 'wrong'>>,
  from?: PracticeOrigin,
): SubjectPracticeAction | null {
  const totalQuestions = concepts.reduce((sum, c) => sum + c.total, 0);
  if (totalQuestions <= 0) return null;

  const totalWrong = concepts.reduce((sum, c) => sum + c.wrong, 0);
  if (totalWrong > 0) {
    return {
      filter: 'wrong',
      count: totalWrong,
      label: `Fix mistakes (${totalWrong})`,
      href: practiceHref({subject}, 'wrong', undefined, from),
    };
  }

  const totalUnseen = concepts.reduce((sum, c) => sum + Math.max(0, c.total - c.answered), 0);
  if (totalUnseen > 0) {
    return {
      filter: 'unseen',
      count: totalUnseen,
      label: `New questions (${totalUnseen})`,
      href: practiceHref({subject}, 'unseen', undefined, from),
    };
  }

  return {
    filter: 'all',
    count: totalQuestions,
    label: `Practise all (${totalQuestions})`,
    href: practiceHref({subject}, 'all', undefined, from),
  };
}

/** Direct mistake-practice link for a subject. */
export function subjectFixMistakesHref(subject: string, from?: PracticeOrigin): string {
  return practiceHref({subject}, 'wrong', undefined, from);
}

/** Subject-filtered confident-miss practice link on /practice. */
export function subjectConfidentMissesHref(subject: string): string {
  return `/practice?queue=confident_misses&subject=${encodeURIComponent(subject)}`;
}

/** Full concept map link for a subject in the Question Bank. */
export function subjectConceptMapHref(subject: string): string {
  return `/bank/${encodeURIComponent(subject)}`;
}
