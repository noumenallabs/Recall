'use client';

import {useCallback, useEffect, useMemo, useState} from 'react';
import Link from 'next/link';
import {Check, ChevronLeft, Layers} from 'lucide-react';
import {Button} from '../ui/Button';
import {Progress} from '../ui/Progress';
import {useAnnouncer} from '../ui/LiveRegion';
import type {FlashcardItem, FlashcardRating, ReviewFlashcardResult} from '../../lib/traps';
import {
  formatFlashcardInterval,
  parseClozeSegments,
  previewFlashcardIntervalDays,
} from '../../lib/flashcards';

export type FlashcardReviewSessionProps = {
  deckName: string;
  cards: readonly FlashcardItem[];
  onRate: (cardId: string, rating: FlashcardRating) => Promise<{ok: true; data: ReviewFlashcardResult} | {ok: false; message: string}>;
  onExit: () => void;
};

const RATINGS: ReadonlyArray<{value: FlashcardRating; label: string; keyHint: string; tone: 'trap' | 'neutral' | 'ok'}> = [
  {value: 'again', label: 'Again', keyHint: '1', tone: 'trap'},
  {value: 'unsure', label: 'Unsure', keyHint: '2', tone: 'neutral'},
  {value: 'sure', label: 'Sure', keyHint: '3', tone: 'ok'},
];

/**
 * Full keyboard-accessible Basic & Cloze flashcard review session inside BankHub.
 * Space / Enter reveals the card; 1 (Again), 2 (Unsure), 3 (Sure) schedules the next review.
 */
export function FlashcardReviewSession({
  deckName,
  cards,
  onRate,
  onExit,
}: FlashcardReviewSessionProps) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<Array<{cardId: string; rating: FlashcardRating; dueOn: string}>>([]);

  const total = cards.length;
  const current = index < total ? cards[index] : null;
  const isDone = !current;

  const clozeSegments = useMemo(
    () => (current?.cardType === 'cloze' ? parseClozeSegments(current.front) : []),
    [current],
  );

  const handleReveal = useCallback(() => {
    if (revealed || isDone) return;
    setRevealed(true);
    setError(null);
    announcePolite('Answer revealed. Choose Again, Unsure, or Sure.');
  }, [revealed, isDone, announcePolite]);

  const handleRate = useCallback(
    async (rating: FlashcardRating) => {
      if (!current || !revealed || busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await onRate(current.id, rating);
        if (!res.ok) {
          setError(res.message);
          announceAssertive(res.message);
          return;
        }
        setCompleted((prev) => [...prev, {cardId: current.id, rating, dueOn: res.data.dueOn}]);
        setIndex((i) => i + 1);
        setRevealed(false);
        announcePolite(`Rated ${rating}. Next due ${res.data.dueOn}.`);
      } finally {
        setBusy(false);
      }
    },
    [current, revealed, busy, onRate, announceAssertive, announcePolite],
  );

  // Keyboard shortcuts: Space / Enter to flip, 1 / 2 / 3 to rate.
  useEffect(() => {
    if (isDone) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input,textarea,select,[contenteditable=true]')) return;

      if (!revealed && (event.key === ' ' || event.key === 'Enter')) {
        if (target?.closest('button,a')) return;
        event.preventDefault();
        handleReveal();
        return;
      }

      if (revealed && !busy) {
        if (event.key === '1') {
          event.preventDefault();
          void handleRate('again');
        } else if (event.key === '2') {
          event.preventDefault();
          void handleRate('unsure');
        } else if (event.key === '3') {
          event.preventDefault();
          void handleRate('sure');
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDone, revealed, busy, handleReveal, handleRate]);

  const progressPct = total > 0 ? Math.round((completed.length / total) * 100) : 100;

  if (isDone) {
    const sureCount = completed.filter((c) => c.rating === 'sure').length;
    const unsureCount = completed.filter((c) => c.rating === 'unsure').length;
    const againCount = completed.filter((c) => c.rating === 'again').length;
    return (
      <section className="fc-review fc-review--done" aria-label="Flashcard review complete">
        <div className="fc-review__done-icon" aria-hidden="true">
          <Check size={24} strokeWidth={2.2} />
        </div>
        <h2 className="fc-review__done-title">Deck review complete</h2>
        <p className="rd-meta">
          Reviewed {completed.length} {completed.length === 1 ? 'card' : 'cards'} in <strong>{deckName}</strong>.
        </p>
        <dl className="fc-review__summary">
          <div>
            <dt>Sure</dt>
            <dd className="ui-num">{sureCount}</dd>
          </div>
          <div>
            <dt>Unsure</dt>
            <dd className="ui-num">{unsureCount}</dd>
          </div>
          <div>
            <dt>Again</dt>
            <dd className="ui-num">{againCount}</dd>
          </div>
        </dl>
        <div className="fc-review__done-actions">
          <Button type="button" variant="primary" size="md" onClick={onExit}>
            Back to decks
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="fc-review" aria-label={`Reviewing ${deckName}`} data-flashcard-review="true">
      <div className="fc-review__top">
        <button type="button" className="fc-review__back ui-tactile" onClick={onExit}>
          <ChevronLeft size={16} aria-hidden="true" />
          <span>Decks</span>
        </button>
        <div className="fc-review__meta">
          <span className="fc-review__deck">{deckName}</span>
          <span className="fc-review__counter ui-num">
            {index + 1} / {total}
          </span>
        </div>
      </div>

      <Progress label="Flashcard review progress" value={progressPct} />

      <article className="fc-review__card">
        <div className="fc-review__card-head">
          <span className="fc-type-pill">
            <Layers size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>{current.cardType === 'cloze' ? 'Cloze' : 'Basic'}</span>
          </span>
          {current.sourceSubject ? (
            <span className="rd-meta">{current.sourceSubject}</span>
          ) : null}
        </div>

        <div className="fc-review__prompt">
          {current.cardType === 'cloze' ? (
            <p className="fc-review__prose">
              {clozeSegments.map((seg, i) =>
                seg.kind === 'cloze' ? (
                  revealed ? (
                    <mark key={i} className="fc-cloze-revealed">
                      {seg.answer}
                    </mark>
                  ) : (
                    <span key={i} className="fc-cloze-blank" aria-label="Hidden cloze deletion">
                      [{seg.hint ?? '...'}]
                    </span>
                  )
                ) : (
                  <span key={i}>{seg.text}</span>
                ),
              )}
            </p>
          ) : (
            <p className="fc-review__prose">{current.front}</p>
          )}
        </div>

        {revealed ? (
          <div className="fc-review__answer" data-revealed="true">
            {current.cardType === 'basic' ? (
              <p className="fc-review__prose">{current.back}</p>
            ) : current.back ? (
              <p className="fc-review__extra">{current.back}</p>
            ) : null}
            {current.sourceTitle ? (
              <p className="fc-review__source ui-small">
                Source:{' '}
                {current.sourceSubject ? (
                  <Link href={`/bank/${encodeURIComponent(current.sourceSubject)}`} className="rd-link">
                    {current.sourceTitle}
                  </Link>
                ) : (
                  <span>{current.sourceTitle}</span>
                )}
              </p>
            ) : null}
          </div>
        ) : null}
      </article>

      {error ? (
        <p className="fc-composer__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="fc-review__controls">
        {!revealed ? (
          <Button type="button" variant="primary" size="lg" onClick={handleReveal}>
            Show answer <span className="fc-key-hint" aria-hidden="true">Space</span>
          </Button>
        ) : (
          <div className="fc-review__ratings" role="group" aria-label="Rate your recall">
            {RATINGS.map((r) => {
              const days = previewFlashcardIntervalDays(current.intervalDays, current.reps, r.value);
              return (
                <button
                  key={r.value}
                  type="button"
                  className={`fc-rate-btn ui-tactile fc-rate-btn--${r.tone}`}
                  disabled={busy}
                  onClick={() => void handleRate(r.value)}
                >
                  <span className="fc-rate-btn__label">
                    {r.label} <kbd className="fc-key-hint">{r.keyHint}</kbd>
                  </span>
                  <span className="fc-rate-btn__interval ui-num">
                    {formatFlashcardInterval(days)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
