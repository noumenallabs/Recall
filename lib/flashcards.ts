// Shared client-safe types, validation, sanitization, cloze helpers, and SRS preview for custom flashcards.

export const MAX_DECK_NAME_LENGTH = 80;
export const MAX_FLASHCARD_FRONT_LENGTH = 2000;
export const MAX_FLASHCARD_BACK_LENGTH = 2000;
export const MAX_FLASHCARD_DECKS = 100;

export type FlashcardType = 'basic' | 'cloze';
export type FlashcardRating = 'again' | 'unsure' | 'sure';

export type FlashcardDeck = {
  id: string;
  name: string;
  totalCards: number;
  dueCards: number;
  createdAt: string;
  updatedAt: string;
};

export type FlashcardDecksSummary = {
  decks: FlashcardDeck[];
  totalCards: number;
  totalDue: number;
};

export type FlashcardItem = {
  id: string;
  deckId: string;
  deckName: string;
  cardType: FlashcardType;
  front: string;
  back: string;
  sourceItemId: string | null;
  sourceSubject: string | null;
  sourceTitle: string | null;
  intervalDays: number;
  dueOn: string;
  reps: number;
  lapses: number;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FlashcardListResult = {
  cards: FlashcardItem[];
  totalMatching: number;
  hasMore: boolean;
};

export type CreateFlashcardResult = {
  card: FlashcardItem;
  deck: FlashcardDeck;
  itemCardCount: number;
};

export type ReviewFlashcardResult = {
  id: string;
  deckId: string;
  intervalDays: number;
  dueOn: string;
  reps: number;
  lapses: number;
  lastReviewedAt: string | null;
};

export type FlashcardDeckExport = {
  deck: {id: string; name: string};
  cards: Array<{
    id: string;
    cardType: FlashcardType;
    front: string;
    back: string;
    sourceItemId: string | null;
    sourceSubject: string | null;
    sourceTitle: string | null;
    createdAt: string;
  }>;
};

export type ClozeSegment =
  | {kind: 'text'; text: string}
  | {kind: 'cloze'; index: number; answer: string; hint: string | null};

const CLOZE_RE = /\{\{c([1-9][0-9]*)::([^}]+?)\}\}/g;

/**
 * Strips HTML tags (including script/style blocks) and control characters while
 * preserving newlines and Anki cloze markup (`{{c1::...}}`).
 */
export function sanitizeFlashcardText(input: string): string {
  if (!input) return '';
  let text = String(input);
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  text = text.replace(/\r\n?/g, '\n');
  return text.trim();
}

export function sanitizeDeckName(input: string): string {
  return sanitizeFlashcardText(input).replace(/\s+/g, ' ').trim();
}

export function validateDeckName(input: string): {ok: true; name: string} | {ok: false; message: string} {
  const name = sanitizeDeckName(input);
  if (!name) return {ok: false, message: 'Enter a deck name.'};
  if (name.length > MAX_DECK_NAME_LENGTH) {
    return {ok: false, message: `Deck names must be ${MAX_DECK_NAME_LENGTH} characters or fewer.`};
  }
  return {ok: true, name};
}

export function validateFlashcardFields(
  cardType: FlashcardType,
  rawFront: string,
  rawBack: string,
): {ok: true; front: string; back: string} | {ok: false; message: string} {
  const front = sanitizeFlashcardText(rawFront);
  const back = sanitizeFlashcardText(rawBack);

  if (!front) {
    return {
      ok: false,
      message: cardType === 'cloze' ? 'Enter cloze text.' : 'Enter front text for the card.',
    };
  }
  if (front.length > MAX_FLASHCARD_FRONT_LENGTH) {
    return {
      ok: false,
      message: `Front text must be ${MAX_FLASHCARD_FRONT_LENGTH.toLocaleString('en-IN')} characters or fewer.`,
    };
  }
  if (back.length > MAX_FLASHCARD_BACK_LENGTH) {
    return {
      ok: false,
      message: `Back text must be ${MAX_FLASHCARD_BACK_LENGTH.toLocaleString('en-IN')} characters or fewer.`,
    };
  }
  if (cardType === 'basic' && !back) {
    return {ok: false, message: 'Enter back text for a Basic card.'};
  }
  if (cardType === 'cloze' && !hasValidCloze(front)) {
    return {
      ok: false,
      message: 'Wrap at least one phrase as a cloze deletion, e.g. {{c1::answer}}.',
    };
  }
  return {ok: true, front, back};
}

/** Parses `{{c1::answer}}` and `{{c1::answer::hint}}` into safe render segments. */
export function parseClozeSegments(text: string): ClozeSegment[] {
  const out: ClozeSegment[] = [];
  let cursor = 0;
  CLOZE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CLOZE_RE.exec(text)) !== null) {
    if (match.index > cursor) {
      out.push({kind: 'text', text: text.slice(cursor, match.index)});
    }
    const index = Number.parseInt(match[1], 10);
    const body = match[2];
    const hintSplit = body.indexOf('::');
    const answer = (hintSplit === -1 ? body : body.slice(0, hintSplit)).trim();
    const hint = hintSplit === -1 ? null : body.slice(hintSplit + 2).trim() || null;
    if (answer) {
      out.push({kind: 'cloze', index, answer, hint});
    } else {
      out.push({kind: 'text', text: match[0]});
    }
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    out.push({kind: 'text', text: text.slice(cursor)});
  }
  return out;
}

export function hasValidCloze(text: string): boolean {
  return parseClozeSegments(text).some((seg) => seg.kind === 'cloze');
}

export function getClozeOrdinals(text: string): number[] {
  const seen = new Set<number>();
  for (const seg of parseClozeSegments(text)) {
    if (seg.kind === 'cloze') seen.add(seg.index);
  }
  return Array.from(seen).sort((a, b) => a - b);
}

/** Returns the next unused cloze number (`1`, `2`, ...) for a given text. */
export function nextClozeNumber(text: string): number {
  const ordinals = getClozeOrdinals(text);
  if (ordinals.length === 0) return 1;
  return ordinals[ordinals.length - 1] + 1;
}

/**
 * Wraps the selected range inside `text` with `{{cN::...}}`.
 * If no text is selected, inserts a `{{cN::answer}}` placeholder at the cursor.
 */
export function wrapSelectionAsCloze(
  text: string,
  selectionStart: number,
  selectionEnd: number,
): {nextText: string; nextStart: number; nextEnd: number} {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const num = nextClozeNumber(text);
  const selected = text.slice(safeStart, safeEnd);
  const prefix = `{{c${num}::`;
  const suffix = '}}';

  if (selected.trim().length > 0) {
    const leadingWs = selected.match(/^\s*/)?.[0] ?? '';
    const trailingWs = selected.match(/\s*$/)?.[0] ?? '';
    const inner = selected.trim();
    const replacement = `${leadingWs}${prefix}${inner}${suffix}${trailingWs}`;
    const nextText = `${text.slice(0, safeStart)}${replacement}${text.slice(safeEnd)}`;
    const nextCursor = safeStart + replacement.length;
    return {nextText, nextStart: nextCursor, nextEnd: nextCursor};
  }

  const placeholder = 'answer';
  const replacement = `${prefix}${placeholder}${suffix}`;
  const nextText = `${text.slice(0, safeStart)}${replacement}${text.slice(safeEnd)}`;
  const innerStart = safeStart + prefix.length;
  return {nextText, nextStart: innerStart, nextEnd: innerStart + placeholder.length};
}

/** Mirrors SQL SM-2 in `traps.review_flashcard` for rating button interval previews. */
export function previewFlashcardIntervalDays(
  intervalDays: number,
  reps: number,
  rating: FlashcardRating,
): number {
  if (rating === 'again') return 1;
  if (reps <= 0 || intervalDays <= 0) {
    return rating === 'sure' ? 3 : 2;
  }
  const factor = rating === 'sure' ? 2.5 : 1.5;
  return Math.min(180, Math.max(intervalDays + 1, Math.ceil(intervalDays * factor)));
}

export function formatFlashcardInterval(days: number): string {
  if (days <= 1) return '1d';
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  return `${months}mo`;
}

/** Sanitizes a custom deck name into a clean `.apkg` download filename. */
export function formatApkgFilename(deckName: string): string {
  const slug = sanitizeDeckName(deckName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${slug || 'recall-flashcards'}.apkg`;
}
