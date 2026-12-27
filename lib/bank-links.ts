import type { BankConcept, BankFilter } from "./traps";
import type { SetSize } from "./paged-run";

/** Link to a set of questions in the Questions tab. A concept set also names its subject. */
export function practiceHref(
  target: { subject?: string | null; concept?: string | null },
  filter: BankFilter,
  size?: SetSize,
) {
  const q = new URLSearchParams();
  if (target.subject) q.set("subject", target.subject);
  if (target.concept) q.set("concept", target.concept);
  q.set("filter", filter);
  if (size) q.set("size", String(size));
  return `/bank/practice?${q}`;
}

export type ConceptState = "done" | "progress" | "weak" | "unseen";

/** Done: every question answered, none wrong. Weak: any wrong last time. */
export function conceptState(
  c: Pick<BankConcept, "total" | "answered" | "wrong">,
): ConceptState {
  if (c.wrong > 0) return "weak";
  if (c.answered === 0) return "unseen";
  return c.answered >= c.total ? "done" : "progress";
}

/** Concepts in reading order: case and accents ignored, so "Acquired" sits with "AIRE". */
export function byTitle<T extends { title: string }>(list: T[]) {
  return [...list].sort((a, b) =>
    a.title.localeCompare(b.title, "en", {
      sensitivity: "base",
      numeric: true,
    }),
  );
}

/** Maximum number of concepts shown inline inside an expanded Mark sheet subject drawer. */
export const MAX_INLINE_CONCEPTS = 8;

/**
 * Ranks concepts inside a subject weakest first:
 * 1. Highest wrong count descending
 * 2. Lowest accuracy ascending (answered concepts before unseen when wrong === 0)
 * 3. Deterministic alphabetical title order
 */
export function rankWeakConcepts<
  T extends Pick<BankConcept, "title" | "answered" | "correct" | "wrong">,
>(concepts: ReadonlyArray<T>): T[] {
  return [...concepts].sort((a, b) => {
    if (b.wrong !== a.wrong) return b.wrong - a.wrong;
    const accA = a.answered > 0 ? a.correct / a.answered : 1.01;
    const accB = b.answered > 0 ? b.correct / b.answered : 1.01;
    if (accA !== accB) return accA - accB;
    return a.title.localeCompare(b.title, "en", {
      sensitivity: "base",
      numeric: true,
    });
  });
}

/** Direct practice link for a concept: uses filter=wrong whenever wrong answers exist. */
export function conceptPracticeHref(
  subject: string,
  concept: Pick<BankConcept, "conceptId" | "total" | "answered" | "wrong">,
): string {
  const filter: BankFilter =
    concept.wrong > 0
      ? "wrong"
      : concept.answered < concept.total
        ? "unseen"
        : "all";
  return practiceHref({ subject, concept: concept.conceptId }, filter);
}

/** Direct mistake-practice link for a subject. */
export function subjectFixMistakesHref(subject: string): string {
  return practiceHref({ subject }, "wrong");
}

/** Subject-filtered confident-miss practice link on /practice. */
export function subjectConfidentMissesHref(subject: string): string {
  return `/practice?queue=confident_misses&subject=${encodeURIComponent(subject)}`;
}

/** Full concept map link for a subject in the Question Bank. */
export function subjectConceptMapHref(subject: string): string {
  return `/bank/${encodeURIComponent(subject)}`;
}
