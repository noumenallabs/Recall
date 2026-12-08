import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  type Card,
  type Grade,
} from 'ts-fsrs';
import type {
  ConceptSrsRecord,
  ConceptStatus,
  ConfidenceLevel,
  FsrsCardState,
} from './types';

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: false,
    enable_short_term: true,
    request_retention: 0.9,
  })
);

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function toTsFsrsCard(state: FsrsCardState): Card {
  return {
    due: new Date(state.due),
    stability: state.stability,
    difficulty: state.difficulty,
    scheduled_days: state.scheduled_days,
    learning_steps: state.learning_steps,
    reps: state.reps,
    lapses: state.lapses,
    state: state.state as Card['state'],
    last_review: state.last_review ? new Date(state.last_review) : undefined,
  };
}

function fromTsFsrsCard(card: Card): FsrsCardState {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: 0,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : undefined,
  };
}

export function createInitialSrsRecord(unitId: string, now = new Date()): ConceptSrsRecord {
  const empty = createEmptyCard(now);
  return {
    unitId,
    card: fromTsFsrsCard(empty),
    dueAt: now.toISOString(),
    provisional: false,
    consecutiveSureCorrect: 0,
    status: 'unseen',
  };
}

/**
 * Exact v3 rating map (04_ARCHITECTURE.md §5):
 * - wrong + any confidence -> Again
 * - correct + guess        -> Again (marked provisional)
 * - correct + unsure       -> Hard
 * - correct + sure         -> Good
 * Easy is unused in the pilot.
 */
export function mapOutcomeToGrade(
  correct: boolean,
  confidence: ConfidenceLevel
): { grade: Grade; provisional: boolean } {
  if (!correct) {
    return { grade: Rating.Again, provisional: false };
  }
  if (confidence === 'guess') {
    return { grade: Rating.Again, provisional: true };
  }
  if (confidence === 'unsure') {
    return { grade: Rating.Hard, provisional: false };
  }
  return { grade: Rating.Good, provisional: false };
}

export function computeConceptStatus(record: {
  lastOutcome?: 'correct' | 'wrong';
  consecutiveSureCorrect: number;
  firstSureCorrectAt?: string;
  lastSureCorrectAt?: string;
}): ConceptStatus {
  if (!record.lastOutcome) return 'unseen';
  if (record.lastOutcome === 'wrong') return 'learning';
  if (
    record.consecutiveSureCorrect >= 2 &&
    record.firstSureCorrectAt &&
    record.lastSureCorrectAt
  ) {
    const span =
      new Date(record.lastSureCorrectAt).getTime() -
      new Date(record.firstSureCorrectAt).getTime();
    if (span >= SEVEN_DAYS_MS) {
      return 'stable';
    }
  }
  return 'recovering';
}

export function applyFsrsReview(
  existing: ConceptSrsRecord | undefined,
  unitId: string,
  correct: boolean,
  confidence: ConfidenceLevel,
  now = new Date()
): { record: ConceptSrsRecord; nextDueLabel: string; outcomeMessage: string } {
  const base = existing ?? createInitialSrsRecord(unitId, now);
  const { grade, provisional } = mapOutcomeToGrade(correct, confidence);
  const card = toTsFsrsCard(base.card);
  const scheduled = scheduler.next(card, now, grade);

  // For Again/provisional guesses, ensure next due is at least tomorrow in daily pilot flow
  // if FSRS short-term learning step is minutes away, keep a clean daily boundary for Today queue
  let nextDue = scheduled.card.due;
  if (grade === Rating.Again) {
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    if (nextDue.getTime() < tomorrow.getTime()) {
      nextDue = tomorrow;
    }
  }

  let consecutiveSureCorrect = base.consecutiveSureCorrect;
  let firstSureCorrectAt = base.firstSureCorrectAt;
  let lastSureCorrectAt = base.lastSureCorrectAt;

  if (correct && confidence === 'sure') {
    consecutiveSureCorrect += 1;
    if (!firstSureCorrectAt) {
      firstSureCorrectAt = now.toISOString();
    }
    lastSureCorrectAt = now.toISOString();
  } else {
    consecutiveSureCorrect = 0;
    firstSureCorrectAt = undefined;
    lastSureCorrectAt = undefined;
  }

  const lastOutcome: 'correct' | 'wrong' = correct ? 'correct' : 'wrong';
  const status = computeConceptStatus({
    lastOutcome,
    consecutiveSureCorrect,
    firstSureCorrectAt,
    lastSureCorrectAt,
  });

  const nextCardState = fromTsFsrsCard({ ...scheduled.card, due: nextDue });

  const record: ConceptSrsRecord = {
    unitId,
    card: nextCardState,
    dueAt: nextDue.toISOString(),
    provisional,
    consecutiveSureCorrect,
    firstSureCorrectAt,
    lastSureCorrectAt,
    lastOutcome,
    lastConfidence: confidence,
    lastReviewedAt: now.toISOString(),
    status,
  };

  const nextDueLabel = formatRelativeDue(nextDue, now);
  const outcomeMessage = getOutcomeMessage(correct, confidence);

  return { record, nextDueLabel, outcomeMessage };
}

export function getOutcomeMessage(
  correct: boolean,
  confidence: ConfidenceLevel
): string {
  if (correct && confidence === 'sure') return 'Correct.';
  if (correct && confidence === 'unsure') {
    return "Correct. We'll check this again soon.";
  }
  if (correct && confidence === 'guess') {
    return 'Correct, but you guessed. Counts as not yet known; back in your plan tomorrow.';
  }
  if (!correct && confidence === 'sure') {
    return 'You were sure. This is now top priority.';
  }
  return 'Added to your mistakes. First recall: tomorrow.';
}

export function computeRetrievability(record: ConceptSrsRecord, now = new Date()): number {
  const card = toTsFsrsCard(record.card);
  if (card.reps === 0 || !card.last_review || card.stability <= 0) return 0;
  const elapsedDays = Math.max(
    0,
    (now.getTime() - card.last_review.getTime()) / (24 * 60 * 60 * 1000)
  );
  // FSRS power-law forgetting curve (FACTOR = 19/81, DECAY = -0.5)
  const r = Math.pow(1 + (19 / 81) * (elapsedDays / card.stability), -0.5);
  return Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 0;
}

export function formatRelativeDue(due: Date, now = new Date()): string {
  const diffHours = (due.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (diffHours <= 30) return 'tomorrow';
  const days = Math.max(2, Math.round(diffHours / 24));
  if (days < 14) return `in ${days} days`;
  const weeks = Math.round(days / 7);
  return `in ${weeks} weeks`;
}
