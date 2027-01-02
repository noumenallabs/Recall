'use client';

import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {Layers, Plus} from 'lucide-react';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import type {CreateFlashcardResult, FlashcardDeck, FlashcardItem, FlashcardType} from '../../lib/traps';
import {
  MAX_DECK_NAME_LENGTH,
  MAX_FLASHCARD_BACK_LENGTH,
  MAX_FLASHCARD_FRONT_LENGTH,
  parseClozeSegments,
  validateDeckName,
  validateFlashcardFields,
  wrapSelectionAsCloze,
} from '../../lib/flashcards';
import {useStudentActions} from './actions-context';
import type {StudentActions} from './actions';

export type FlashcardComposerProps = {
  /** Pre-filled snippet from highlighted text, or stem/rationale when opened from action bar. */
  initialFront?: string;
  /** Pre-filled back text (for Basic mode) or extra note (for Cloze mode). */
  initialBack?: string;
  initialCardType?: FlashcardType;
  /** Question metadata used to default the deck selector and link back to the source question. */
  sourceItemId?: string | null;
  sourceSubject?: string | null;
  sourceTitle?: string | null;
  /** Optional existing card when editing in BankFlashcardsTab. */
  editingCard?: FlashcardItem | null;
  /** Optional preloaded decks to avoid an extra round trip. */
  initialDecks?: readonly FlashcardDeck[];
  /** Optional actions override (e.g. preview or test). */
  actions?: Pick<StudentActions, 'listFlashcardDecksAction' | 'createFlashcardDeckAction' | 'createFlashcardAction' | 'updateFlashcardAction'>;
  onSaved?: (result: CreateFlashcardResult) => void;
  onUpdated?: (card: FlashcardItem) => void;
  onClose?: () => void;
  autoFocus?: boolean;
};

const CREATE_NEW_DECK_VALUE = '__create_new__';

/**
 * Inline Basic / Cloze flashcard composer matching the approved Stitch mockup.
 * Opens directly inside practice reveal, mock review, or BankHub without navigation.
 */
export function FlashcardComposer({
  initialFront = '',
  initialBack = '',
  initialCardType = 'cloze',
  sourceItemId = null,
  sourceSubject = null,
  sourceTitle = null,
  editingCard = null,
  initialDecks,
  actions,
  onSaved,
  onUpdated,
  onClose,
  autoFocus = true,
}: FlashcardComposerProps) {
  const {actions: ctxActions} = useStudentActions();
  const act = actions ?? ctxActions;
  const {announceAssertive, announcePolite} = useAnnouncer();

  const headingId = useId();
  const frontId = useId();
  const backId = useId();
  const deckIdField = useId();
  const newDeckId = useId();
  const frontRef = useRef<HTMLTextAreaElement>(null);

  const isEditMode = Boolean(editingCard);
  const defaultSubjectDeck = sourceSubject?.trim() || 'General';

  const [cardType, setCardType] = useState<FlashcardType>(editingCard?.cardType ?? initialCardType);
  const [front, setFront] = useState<string>(editingCard?.front ?? initialFront);
  const [back, setBack] = useState<string>(editingCard?.back ?? initialBack);
  const [decks, setDecks] = useState<FlashcardDeck[]>(() => (initialDecks ? [...initialDecks] : []));
  const [decksLoaded, setDecksLoaded] = useState<boolean>(Boolean(initialDecks));
  const [selectedDeckValue, setSelectedDeckValue] = useState<string>(() => {
    if (editingCard) return editingCard.deckId;
    if (initialDecks && initialDecks.length > 0) {
      const match = initialDecks.find((d) => d.name.toLowerCase() === defaultSubjectDeck.toLowerCase());
      if (match) return match.id;
    }
    return `subject:${defaultSubjectDeck}`;
  });
  const [newDeckName, setNewDeckName] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  // Sync incoming prefill if user clicks Create flashcard on a new selection while composer is open.
  const prevInitialFrontRef = useRef(initialFront);
  useEffect(() => {
    if (editingCard) return;
    if (initialFront && initialFront !== prevInitialFrontRef.current) {
      prevInitialFrontRef.current = initialFront;
      setFront(initialFront);
      setStatus(null);
      setError(null);
      frontRef.current?.focus({preventScroll: true});
    }
  }, [initialFront, editingCard]);

  // Load decks if not provided by parent.
  useEffect(() => {
    if (decksLoaded) return;
    let alive = true;
    void act.listFlashcardDecksAction().then((res) => {
      if (!alive) return;
      setDecksLoaded(true);
      if (!res.ok) return;
      setDecks(res.data.decks);
      if (editingCard) {
        setSelectedDeckValue(editingCard.deckId);
        return;
      }
      const match = res.data.decks.find((d) => d.name.toLowerCase() === defaultSubjectDeck.toLowerCase());
      if (match) {
        setSelectedDeckValue(match.id);
      } else {
        setSelectedDeckValue(`subject:${defaultSubjectDeck}`);
      }
    });
    return () => {
      alive = false;
    };
  }, [act, decksLoaded, defaultSubjectDeck, editingCard]);

  useEffect(() => {
    if (!autoFocus) return;
    frontRef.current?.focus({preventScroll: true});
  }, [autoFocus]);

  const hasSubjectDeckInList = useMemo(
    () => decks.some((d) => d.name.toLowerCase() === defaultSubjectDeck.toLowerCase()),
    [decks, defaultSubjectDeck],
  );

  const clozePreviewSegments = useMemo(
    () => (cardType === 'cloze' ? parseClozeSegments(front) : []),
    [cardType, front],
  );
  const hasClozeMarker = useMemo(
    () => clozePreviewSegments.some((s) => s.kind === 'cloze'),
    [clozePreviewSegments],
  );

  function handleWrapCloze() {
    const el = frontRef.current;
    const start = el ? el.selectionStart : front.length;
    const end = el ? el.selectionEnd : front.length;
    const wrapped = wrapSelectionAsCloze(front, start, end);
    setFront(wrapped.nextText);
    setError(null);
    if (el) {
      requestAnimationFrame(() => {
        el.focus({preventScroll: true});
        el.setSelectionRange(wrapped.nextStart, wrapped.nextEnd);
      });
    }
  }

  async function handleSave() {
    if (busy) return;
    setError(null);
    setStatus(null);

    const validated = validateFlashcardFields(cardType, front, back);
    if (!validated.ok) {
      setError(validated.message);
      announceAssertive(validated.message);
      return;
    }

    let resolvedDeckId: string | null = null;
    let resolvedDeckName: string | null = null;

    if (selectedDeckValue === CREATE_NEW_DECK_VALUE) {
      const checkedDeck = validateDeckName(newDeckName);
      if (!checkedDeck.ok) {
        setError(checkedDeck.message);
        announceAssertive(checkedDeck.message);
        return;
      }
      resolvedDeckName = checkedDeck.name;
    } else if (selectedDeckValue.startsWith('subject:')) {
      resolvedDeckName = selectedDeckValue.slice('subject:'.length).trim() || 'General';
    } else {
      resolvedDeckId = selectedDeckValue;
    }

    setBusy(true);
    try {
      if (editingCard) {
        let targetDeckId = resolvedDeckId;
        if (!targetDeckId && resolvedDeckName) {
          const createdDeck = await act.createFlashcardDeckAction(resolvedDeckName);
          if (!createdDeck.ok) {
            setError(createdDeck.message);
            announceAssertive(createdDeck.message);
            return;
          }
          targetDeckId = createdDeck.data.id;
          setDecks((prev) => [...prev, createdDeck.data]);
          setSelectedDeckValue(createdDeck.data.id);
          setNewDeckName('');
        }
        if (!targetDeckId) {
          setError('Choose a deck.');
          return;
        }
        const res = await act.updateFlashcardAction({
          cardId: editingCard.id,
          deckId: targetDeckId,
          cardType,
          front: validated.front,
          back: validated.back,
        });
        if (!res.ok) {
          setError(res.message);
          announceAssertive(res.message);
          return;
        }
        announcePolite('Flashcard updated.');
        onUpdated?.(res.data);
        onClose?.();
        return;
      }

      const res = await act.createFlashcardAction({
        deckId: resolvedDeckId,
        deckName: resolvedDeckName,
        cardType,
        front: validated.front,
        back: validated.back,
        sourceItemId,
        sourceSubject,
        sourceTitle,
      });
      if (!res.ok) {
        setError(res.message);
        announceAssertive(res.message);
        return;
      }

      // Update local deck dropdown count immediately.
      setDecks((prev) => {
        const exists = prev.some((d) => d.id === res.data.deck.id);
        return exists
          ? prev.map((d) => (d.id === res.data.deck.id ? res.data.deck : d))
          : [...prev, res.data.deck];
      });
      setSelectedDeckValue(res.data.deck.id);
      setNewDeckName('');
      const msg = `Saved to ${res.data.deck.name}.`;
      setStatus(msg);
      announcePolite(msg);
      onSaved?.(res.data);
      onClose?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="fc-composer"
      aria-labelledby={headingId}
      data-flashcard-composer="true"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy && onClose) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="fc-composer__head">
        <div className="fc-composer__title-row">
          <Layers size={18} strokeWidth={1.8} className="fc-composer__icon" aria-hidden="true" />
          <h3 id={headingId} className="fc-composer__title">
            {isEditMode ? 'Edit flashcard' : 'New flashcard'}
          </h3>
        </div>
        <div className="fc-composer__switch" role="tablist" aria-label="Flashcard type">
          <button
            type="button"
            role="tab"
            aria-selected={cardType === 'basic'}
            className={`fc-composer__switch-btn ui-tactile${cardType === 'basic' ? ' fc-composer__switch-btn--active' : ''}`}
            disabled={busy}
            onClick={() => {
              setCardType('basic');
              setError(null);
            }}
          >
            Basic
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={cardType === 'cloze'}
            className={`fc-composer__switch-btn ui-tactile${cardType === 'cloze' ? ' fc-composer__switch-btn--active' : ''}`}
            disabled={busy}
            onClick={() => {
              setCardType('cloze');
              setError(null);
            }}
          >
            Cloze
          </button>
        </div>
      </div>

      <div className="fc-composer__field">
        <div className="fc-composer__field-head">
          <label className="fc-composer__label" htmlFor={frontId}>
            {cardType === 'cloze' ? 'Cloze text' : 'Front'}
          </label>
          <div className="fc-composer__field-tools">
            {cardType === 'cloze' ? (
              <button
                type="button"
                className="fc-composer__wrap-btn ui-tactile"
                disabled={busy}
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleWrapCloze}
              >
                [...] Wrap cloze
              </button>
            ) : null}
            <span className="fc-composer__count ui-num">
              {front.length} / {MAX_FLASHCARD_FRONT_LENGTH}
            </span>
          </div>
        </div>
        <textarea
          ref={frontRef}
          id={frontId}
          className="fc-composer__textarea"
          rows={3}
          maxLength={MAX_FLASHCARD_FRONT_LENGTH}
          value={front}
          disabled={busy}
          onChange={(event) => {
            setFront(event.target.value);
            if (error) setError(null);
            if (status) setStatus(null);
          }}
          placeholder={
            cardType === 'cloze'
              ? 'Highlight a key phrase and tap [...] Wrap cloze to create {{c1::...}}'
              : 'Write the question or recall prompt…'
          }
        />
        {cardType === 'cloze' && hasClozeMarker ? (
          <p className="fc-composer__preview" aria-label="Cloze preview">
            <span className="fc-composer__preview-label">Preview: </span>
            {clozePreviewSegments.map((seg, i) =>
              seg.kind === 'cloze' ? (
                <span key={i} className="fc-cloze-blank">
                  [{seg.hint ?? '...'}]
                </span>
              ) : (
                <span key={i}>{seg.text}</span>
              ),
            )}
          </p>
        ) : null}
      </div>

      <div className="fc-composer__field">
        <div className="fc-composer__field-head">
          <label className="fc-composer__label" htmlFor={backId}>
            {cardType === 'cloze' ? (
              <>
                Extra note <span className="fc-composer__opt">(optional)</span>
              </>
            ) : (
              'Back'
            )}
          </label>
          <span className="fc-composer__count ui-num">
            {back.length} / {MAX_FLASHCARD_BACK_LENGTH}
          </span>
        </div>
        {cardType === 'cloze' ? (
          <input
            id={backId}
            type="text"
            className="fc-composer__input"
            maxLength={MAX_FLASHCARD_BACK_LENGTH}
            value={back}
            disabled={busy}
            onChange={(event) => {
              setBack(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Add clinical pearl, mnemonic, or differentiation…"
          />
        ) : (
          <textarea
            id={backId}
            className="fc-composer__textarea"
            rows={2}
            maxLength={MAX_FLASHCARD_BACK_LENGTH}
            value={back}
            disabled={busy}
            onChange={(event) => {
              setBack(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Write the answer, mechanism, or key distinction…"
          />
        )}
      </div>

      {selectedDeckValue === CREATE_NEW_DECK_VALUE ? (
        <div className="fc-composer__field">
          <label className="fc-composer__label" htmlFor={newDeckId}>
            New deck name
          </label>
          <input
            id={newDeckId}
            type="text"
            className="fc-composer__input"
            maxLength={MAX_DECK_NAME_LENGTH}
            value={newDeckName}
            disabled={busy}
            onChange={(event) => {
              setNewDeckName(event.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Antimicrobials, High-yield ECGs…"
          />
        </div>
      ) : null}

      {sourceTitle && !isEditMode ? (
        <p className="fc-composer__source ui-small">
          Linked to: <strong>{sourceTitle}</strong>
          {sourceSubject ? ` · ${sourceSubject}` : ''}
        </p>
      ) : null}

      {error ? (
        <p className="fc-composer__error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="fc-composer__status" role="status">
          {status}
        </p>
      ) : null}

      <div className="fc-composer__foot">
        <div className="fc-composer__deck-row">
          <label className="fc-composer__label" htmlFor={deckIdField}>
            Deck
          </label>
          <select
            id={deckIdField}
            className="fc-composer__select"
            value={selectedDeckValue}
            disabled={busy}
            onChange={(event) => {
              setSelectedDeckValue(event.target.value);
              if (error) setError(null);
            }}
          >
            {!hasSubjectDeckInList && !isEditMode ? (
              <option value={`subject:${defaultSubjectDeck}`}>
                {defaultSubjectDeck} (new deck)
              </option>
            ) : null}
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.dueCards} due)
              </option>
            ))}
            <option value={CREATE_NEW_DECK_VALUE}>+ New deck…</option>
          </select>
        </div>

        <div className="fc-composer__actions">
          {onClose ? (
            <Button type="button" variant="secondary" size="md" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          ) : null}
          <Button type="button" variant="primary" size="md" loading={busy} onClick={() => void handleSave()}>
            {isEditMode ? 'Update card' : 'Save card'}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Compact inline badge showing how many custom flashcards are attached to a question. */
export function FlashcardCountBadge({count}: {count: number}) {
  if (count <= 0) return null;
  return (
    <span className="fc-count-badge ui-num" aria-label={`${count} ${count === 1 ? 'flashcard' : 'flashcards'} created`}>
      <Layers size={13} strokeWidth={1.8} aria-hidden="true" />
      <span>{count}</span>
    </span>
  );
}

/** Compact button used in practice reveal and mock review action bars to open FlashcardComposer. */
export function CreateFlashcardButton({
  open,
  cardCount = 0,
  itemLabel,
  onClick,
}: {
  open: boolean;
  cardCount?: number;
  itemLabel?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`mp-note-btn fc-trigger-btn${open ? ' fc-trigger-btn--open' : ''}`}
      aria-expanded={open}
      aria-label={itemLabel ? `Create flashcard for ${itemLabel}` : 'Create flashcard'}
      onClick={onClick}
    >
      <Plus size={15} strokeWidth={2} aria-hidden="true" />
      <span>Create flashcard</span>
      {cardCount > 0 ? <FlashcardCountBadge count={cardCount} /> : null}
    </button>
  );
}
