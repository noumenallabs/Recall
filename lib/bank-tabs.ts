import type {ContrastCardSummary} from './traps';

export type BankTab = 'subjects' | 'saved' | 'notes' | 'contrast' | 'flashcards';

export function parseBankTab(raw: string | string[] | undefined | null): BankTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'saved' || val === 'notes' || val === 'contrast' || val === 'flashcards') return val;
  return 'subjects';
}

export type ContrastSubjectCount = {subject: string; count: number};

/** Unique subjects present across released contrast cards, sorted alphabetically. */
export function contrastSubjects(cards: ReadonlyArray<ContrastCardSummary>): ContrastSubjectCount[] {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const subject = card.subject?.trim();
    if (!subject) continue;
    counts.set(subject, (counts.get(subject) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'en', {sensitivity: 'base'}))
    .map(([subject, count]) => ({subject, count}));
}

/** Filter released contrast cards by optional subject and case-insensitive search query. */
export function filterContrastCards<T extends ContrastCardSummary>(
  cards: ReadonlyArray<T>,
  subject: string | null,
  query: string,
): T[] {
  const term = query.trim().toLowerCase();
  return cards.filter((card) => {
    if (subject && card.subject !== subject) return false;
    if (!term) return true;
    if (card.titleA.toLowerCase().includes(term)) return true;
    if (card.titleB.toLowerCase().includes(term)) return true;
    if (card.tell.toLowerCase().includes(term)) return true;
    if (card.subject && card.subject.toLowerCase().includes(term)) return true;
    return card.rows.some(
      (r) =>
        r.feature.toLowerCase().includes(term) ||
        r.a.toLowerCase().includes(term) ||
        r.b.toLowerCase().includes(term),
    );
  });
}

/** Normalize whitespace and truncate a question stem for scannable list previews. */
export function formatStemPreview(stem: string, maxLength = 220): string {
  const normalized = stem.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const slice = normalized.slice(0, Math.max(1, maxLength - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLength * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cutoff.trimEnd()}…`;
}
